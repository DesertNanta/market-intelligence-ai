"""Offline regression tests: HFM web research summaries are local and tamper-evident."""
from __future__ import annotations

import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from research_dashboard_local import read_dashboard, JOURNALS, MANIFESTS, VERSIONS


def hashed(row: dict) -> dict:
    body = json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return {**row, "hash": hashlib.sha256(body.encode()).hexdigest()}


def save_json(path: Path, obj: dict) -> None:
    path.write_text(json.dumps(obj), encoding="utf-8")


class ResearchDashboardTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.original = Path(__file__).parent
        self.locked = ("v2_research_signals.py", "backtest_v2_research.py",
                       "audit_5y_history.py")
        for filename in self.locked:
            (self.root / filename).write_bytes(b"# frozen\n")
        self.hashes = {n: hashlib.sha256((self.root / n).read_bytes()).hexdigest()
                       for n in self.locked}
        self.freeze = "2026-12-04T12:09:19.767837+00:00"
        self.begin = "2026-12-07T14:00:40.445251+00:00"
        self.paper_start = "2026-12-07T14:00:00+00:00"
        self.seed_forward()

    def tearDown(self):
        self.tmp.cleanup()

    def seed_forward(self):
        save_json(self.root / MANIFESTS["forward"], {
            "version": VERSIONS["forward"], "symbol": "XAUUSDc",
            "broker": "HFM", "tradeReady": False,
            "sourceFilesSHA256": self.hashes,
            "journalName": JOURNALS["forward"], "frozenAtUTC": self.freeze,
        })
        record = hashed({
            "version": VERSIONS["forward"], "broker": "HFM",
            "symbol": "XAUUSDc", "prevHash": "0" * 64,
            "timeframe": "M15", "time": "2026-12-04T12:15:00+00:00",
            "capturedAtUTC": "2026-12-04T12:31:00+00:00",
            "closeAtUTC": "2026-12-04T12:30:00+00:00",
            "open": 3500.0, "high": 3502.0, "low": 3498.0,
            "close": 3501.0, "tickVolume": 100, "spreadPoints": 10,
        })
        (self.root / JOURNALS["forward"]).write_text(json.dumps(record) + "\n")

    def seed_signal(self, candidate=False):
        (self.root / "forward_v2_signal_monitor.py").write_bytes(
            (self.original / "forward_v2_signal_monitor.py").read_bytes())
        sha = hashlib.sha256((self.root / "forward_v2_signal_monitor.py").read_bytes()).hexdigest()
        save_json(self.root / MANIFESTS["signal"], {
            "version": VERSIONS["signal"], "symbol": "XAUUSDc",
            "broker": "HFM", "tradeReady": False,
            "strategySHA256": self.hashes, "signalEngineSHA256": sha,
            "originalDataFrozenAtUTC": self.freeze, "startedAtUTC": self.begin,
            "journalName": JOURNALS["signal"],
        })
        row = hashed({
            "version": VERSIONS["signal"], "broker": "HFM",
            "symbol": "XAUUSDc", "tradeReady": False, "prevHash": "0" * 64,
            "direction": "BUY" if candidate else "WAIT",
            "reason": "V2A_CANDIDATE_RESEARCH_ONLY" if candidate else "NO_M15_PULLBACK_RECLAIM",
            "candleClosedAtUTC": "2026-12-07T14:45:00+00:00",
            "observedAtUTC": "2026-12-07T14:45:09.930790+00:00",
        })
        (self.root / JOURNALS["signal"]).write_text(json.dumps(row) + "\n")
        return sha

    def seed_paper(self, signal_sha: str):
        (self.root / "paper_v2_quote_simulator.py").write_bytes(
            (self.original / "paper_v2_quote_simulator.py").read_bytes())
        sha = hashlib.sha256((self.root / "paper_v2_quote_simulator.py").read_bytes()).hexdigest()
        save_json(self.root / MANIFESTS["paper"], {
            "version": VERSIONS["paper"], "symbol": "XAUUSDc",
            "broker": "HFM", "tradeReady": False,
            "strategySHA256": self.hashes,
            "signalEngineSHA256": signal_sha,
            "paperEngineSHA256": sha, "dataFrozenAtUTC": self.freeze,
            "signalMonitorStartedAtUTC": self.begin,
            "startedAtUTC": self.paper_start,
            "ledgerName": JOURNALS["paper"],
        })
        candidate = json.loads((self.root / JOURNALS["signal"]).read_text().splitlines()[-1])
        row = hashed({
            "version": VERSIONS["paper"], "broker": "HFM",
            "symbol": "XAUUSDc", "tradeReady": False,
            "brokerOrderSent": False, "prevHash": "0" * 64,
            "event": "OPEN", "tradeId": candidate["hash"][:24],
            "signalHash": candidate["hash"],
            "side": "BUY", "atUTC": "2026-12-07T14:45:12+00:00",
            "entryReference": 3501.3, "stop": 3483.8, "target": 3536.3,
            "initialRiskPrice": 17.5,
            "timeoutAtUTC": "2026-12-07T22:45:00+00:00",
        })
        (self.root / JOURNALS["paper"]).write_text(json.dumps(row) + "\n")
        return row

    def test_only_frozen_data_available(self):
        result = read_dashboard(self.root)
        self.assertEqual(result["forward"]["m15Bars"], 1)
        self.assertEqual(result["forward"]["h1Bars"], 0)
        self.assertEqual(result["signal"]["total"], 0)
        self.assertFalse(result["paper"]["initialized"])
        self.assertFalse(result["tradeReady"])

    def test_show_buy_candidate_and_open_hypothetical_position(self):
        sha = self.seed_signal(candidate=True)
        self.seed_paper(sha)
        result = read_dashboard(self.root)
        self.assertEqual(result["signal"]["total"], 1)
        self.assertEqual(result["signal"]["BUY"], 1)
        self.assertEqual(result["signal"]["lastDecision"]["reason"],
                         "V2A_CANDIDATE_RESEARCH_ONLY")
        self.assertEqual(result["paper"]["opens"], 1)
        self.assertEqual(result["paper"]["openPosition"]["side"], "BUY")
        self.assertEqual(result["paper"]["openPosition"]["stop"], 3483.8)
        self.assertEqual(result["paper"]["openPosition"]["initialRiskPrice"], 17.5)
        self.assertEqual(result["paper"]["openPosition"]["timeoutAtUTC"],
                         "2026-12-07T22:45:00+00:00")
        self.assertEqual(result["lifecycle"]["open"], 1)
        self.assertEqual(result["lifecycle"]["recent"][0]["state"], "OPEN")
        self.assertAlmostEqual(result["lifecycle"]["recent"][0]["latencySeconds"], 2.069, places=3)
        body = json.dumps(result).lower()
        for secret in ("login", "password", "balance", "equity", "server",
                       "account", "api_token", "order_send"):
            self.assertNotIn(secret, body)

    def test_second_buy_waiting_behind_open_paper_is_normal_reliability_state(self):
        sha = self.seed_signal(candidate=True)
        self.seed_paper(sha)
        path = self.root / JOURNALS["signal"]
        original = json.loads(path.read_text().splitlines()[0])
        next_row = hashed({
            "version": VERSIONS["signal"], "broker": "HFM",
            "symbol": "XAUUSDc", "tradeReady": False,
            "prevHash": original["hash"],
            "direction": "BUY", "reason": "V2A_CANDIDATE_RESEARCH_ONLY",
            "candleClosedAtUTC": "2026-12-07T15:15:00+00:00",
            "observedAtUTC": "2026-12-07T15:15:05+00:00",
        })
        with path.open("a", encoding="utf-8") as journal:
            journal.write(json.dumps(next_row) + "\n")
        result = read_dashboard(self.root)
        self.assertEqual(result["lifecycle"]["prospectiveCandidates"], 2)
        self.assertEqual(result["lifecycle"]["open"], 1)
        self.assertEqual(result["lifecycle"]["unprocessed"], 1)
        monitor = result["reliability"]
        self.assertEqual(monitor["version"], "HFM_V2A_PAPER_RELIABILITY_V1")
        self.assertTrue(monitor["blockedByOpenPosition"])
        self.assertEqual(monitor["unprocessedCandidates"], 1)
        self.assertIn("CANDIDATES_WAITING_DURING_OPEN", monitor["flags"])
        self.assertNotIn("UNPROCESSED_WITHOUT_OPEN", monitor["flags"])

    def test_reject_hacked_hash_and_mutated_strategy_source(self):
        self.seed_signal()
        target = self.root / JOURNALS["signal"]
        target.write_text(target.read_text().replace(
            "NO_M15_PULLBACK_RECLAIM", "V2A_CANDIDATE_RESEARCH_ONLY"))
        with self.assertRaisesRegex(ValueError, "gagal validasi"):
            read_dashboard(self.root)
        target.unlink()
        (self.root / self.locked[0]).write_bytes(b"# changed\n")
        with self.assertRaisesRegex(ValueError, "berbeda dengan freeze"):
            read_dashboard(self.root)

    def test_closed_paper_position_is_not_active(self):
        sha = self.seed_signal(candidate=True)
        row = self.seed_paper(sha)
        close = hashed({
            "version": VERSIONS["paper"], "broker": "HFM",
            "symbol": "XAUUSDc", "tradeReady": False,
            "brokerOrderSent": False, "prevHash": row["hash"],
            "event": "CLOSE", "tradeId": row["tradeId"],
            "atUTC": "2026-12-07T15:30:00+00:00",
            "reason": "SAMPLED_TARGET_TOUCH",
            "exitQuoteObserved": 3539.15,
            "exitPriceAssumed": 3539.10,
            "simulatedGrossRBeforeFeesSwaps": 2.16,
        })
        with (self.root / JOURNALS["paper"]).open("a") as stream:
            stream.write(json.dumps(close) + "\n")
        result = read_dashboard(self.root)
        self.assertEqual(result["paper"]["closes"], 1)
        self.assertIsNone(result["paper"]["openPosition"])
        self.assertEqual(result["paper"]["lastEvent"]["grossRBeforeFeesSwaps"], 2.16)
        analytics = result["paper"]["analytics"]
        self.assertEqual(analytics["closedPositions"], 1)
        self.assertEqual(analytics["wins"], 1)
        self.assertEqual(analytics["winRatePct"], 100)
        self.assertIsNone(analytics["grossProfitFactor"])
        self.assertAlmostEqual(analytics["totalGrossR"], 2.16)
        self.assertEqual(analytics["recentClosed"][0]["side"], "BUY")
        self.assertEqual(result["exitAudit"]["closedPositions"], 1)
        self.assertEqual(result["exitAudit"]["arithmeticVerifiedCloses"], 1)
        self.assertTrue(result["exitAudit"]["recent"][0]["arithmeticVerified"])
        self.assertEqual(result["exitAudit"]["recent"][0]["exitPriceAssumed"], 3539.10)
        self.assertEqual(result["lifecycle"]["closed"], 1)
        self.assertEqual(result["lifecycle"]["recent"][0]["state"], "CLOSED")

    def test_reject_rehashed_false_close_r_with_consistent_journal_hash(self):
        sha = self.seed_signal(candidate=True)
        opened = self.seed_paper(sha)
        # The journal chain itself is valid, but the claimed gross R is
        # inconsistent with its recorded sampled quote and assumed exit.
        close = hashed({
            "version": VERSIONS["paper"], "broker": "HFM",
            "symbol": "XAUUSDc", "tradeReady": False,
            "brokerOrderSent": False, "prevHash": opened["hash"],
            "event": "CLOSE", "tradeId": opened["tradeId"],
            "atUTC": "2026-12-07T15:30:00+00:00",
            "reason": "SAMPLED_TARGET_TOUCH",
            "exitQuoteObserved": 3539.15,
            "exitPriceAssumed": 3539.10,
            "simulatedGrossRBeforeFeesSwaps": 99.0,
        })
        with (self.root / JOURNALS["paper"]).open("a") as stream:
            stream.write(json.dumps(close) + "\n")
        with self.assertRaisesRegex(ValueError, "R CLOSE tidak sesuai"):
            read_dashboard(self.root)

    def test_reject_paper_open_risk_or_deadline_tampering_even_when_rehashed(self):
        sha = self.seed_signal(candidate=True)
        self.seed_paper(sha)
        path = self.root / JOURNALS["paper"]
        original = json.loads(path.read_text())
        invalid = [
            {**original, "initialRiskPrice": 99.99},
            {**original, "timeoutAtUTC": "2026-12-07T14:40:00+00:00"},
        ]
        for item in invalid:
            bare = dict(item)
            bare.pop("hash")
            path.write_text(json.dumps(hashed(bare)) + "\n")
            with self.assertRaisesRegex(ValueError, "tidak cocok|sebelum OPEN"):
                read_dashboard(self.root)

    def test_orphan_journal_without_manifest_fails_closed(self):
        (self.root / MANIFESTS["forward"]).unlink()
        with self.assertRaisesRegex(ValueError, "jurnal lokal tanpa manifest"):
            read_dashboard(self.root)

    def test_no_manifest_returns_empty_non_live_status(self):
        (self.root / MANIFESTS["forward"]).unlink()
        (self.root / JOURNALS["forward"]).unlink()
        result = read_dashboard(self.root)
        self.assertFalse(result["forward"]["initialized"])
        self.assertEqual(result["signal"]["total"], 0)
        self.assertFalse(result["paper"]["initialized"])


if __name__ == "__main__":
    unittest.main()
