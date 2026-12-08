"""Offline lineage tests: only hash-bound prospective candidates may reach paper."""
from __future__ import annotations

import unittest

from research_signal_paper_lifecycle import audit_lifecycle

START = "2026-12-08T03:00:00+00:00"
OBS = "2026-12-08T03:15:13.966123+00:00"
OPEN = "2026-12-08T03:15:16.182510+00:00"
DIGEST = "a" * 64


def signal(direction="BUY", reason="V2A_CANDIDATE_RESEARCH_ONLY", hash_value=DIGEST):
    return {
        "hash": hash_value, "direction": direction, "reason": reason,
        "candleClosedAtUTC": "2026-12-08T03:15:00+00:00",
        "observedAtUTC": OBS,
    }


def opened(sha=DIGEST):
    return {
        "event": "OPEN", "signalHash": sha, "tradeId": "trade-1",
        "side": "BUY", "atUTC": OPEN,
    }


class LifecycleTests(unittest.TestCase):
    def test_realistic_buy_open_latency_and_no_fill_claims(self):
        result = audit_lifecycle([signal()], [opened()], START)
        self.assertEqual(result["prospectiveCandidates"], 1)
        self.assertEqual(result["open"], 1)
        self.assertEqual(result["closed"], 0)
        self.assertEqual(result["skipped"], 0)
        self.assertEqual(result["unprocessed"], 0)
        self.assertEqual(result["recent"][0]["state"], "OPEN")
        self.assertAlmostEqual(result["recent"][0]["latencySeconds"], 2.216, places=3)
        self.assertNotIn(DIGEST, str(result))
        self.assertFalse("brokerOrderSent" in str(result))

    def test_close_matched_to_open_and_gross_r(self):
        closed = {"event": "CLOSE", "tradeId": "trade-1",
                  "atUTC": "2026-12-08T04:15:00+00:00",
                  "reason": "MAX_32_M15_ELAPSED",
                  "simulatedGrossRBeforeFeesSwaps": -0.27}
        result = audit_lifecycle([signal()], [opened(), closed], START)
        self.assertEqual(result["closed"], 1)
        self.assertEqual(result["open"], 0)
        self.assertEqual(result["recent"][0]["simulatedGrossRBeforeFeesSwaps"], -0.27)

    def test_valid_skip_can_be_late(self):
        skipped = {
            "event": "SKIP", "signalHash": DIGEST,
            "reason": "MISSED_PROSPECTIVE_WINDOW",
            "atUTC": "2026-12-08T03:18:00+00:00",
        }
        result = audit_lifecycle([signal()], [skipped], START)
        self.assertEqual(result["skipped"], 1)
        self.assertEqual(result["recent"][0]["state"], "SKIPPED")
        self.assertGreater(result["recent"][0]["latencySeconds"], 45)

    def test_unprocessed_does_not_invent_paper_events(self):
        result = audit_lifecycle([signal()], [], START)
        self.assertEqual(result["unprocessed"], 1)
        self.assertEqual(result["open"], 0)
        self.assertEqual(result["recent"][0]["state"], "UNPROCESSED")

    def test_no_paper_cohort_excludes_signal_and_never_backfills(self):
        result = audit_lifecycle([signal()], [], None)
        self.assertFalse(result["paperInitialized"])
        self.assertEqual(result["prospectiveCandidates"], 0)
        self.assertEqual(result["excludedBeforePaperStart"], 1)

    def test_reject_unmatched_event_hash(self):
        with self.assertRaisesRegex(ValueError, "tidak punya kandidat"):
            audit_lifecycle([signal()], [opened("b"*64)], START)

    def test_reject_fake_buy_without_research_reason(self):
        with self.assertRaisesRegex(ValueError, "tanpa alasan"):
            audit_lifecycle([signal(reason="NO_M15_PULLBACK_RECLAIM")], [], START)

    def test_reject_open_before_signal(self):
        before = {**opened(), "atUTC": "2026-12-08T03:15:10+00:00"}
        with self.assertRaisesRegex(ValueError, "mendahului"):
            audit_lifecycle([signal()], [before], START)

    def test_reject_wrong_direction_and_duplicate_open(self):
        with self.assertRaisesRegex(ValueError, "Arah paper"):
            audit_lifecycle([signal()], [{**opened(), "side": "SELL"}], START)
        with self.assertRaisesRegex(ValueError, "berulang"):
            audit_lifecycle([signal()], [opened(), opened()], START)

    def test_wait_signal_not_considered_candidate(self):
        result = audit_lifecycle([
            signal(direction="WAIT", reason="NO_M15_PULLBACK_RECLAIM")
        ], [], START)
        self.assertEqual(result["prospectiveCandidates"], 0)

    def test_cannot_process_candidate_pre_paper_start(self):
        with self.assertRaisesRegex(ValueError, "tidak punya kandidat"):
            audit_lifecycle([signal()], [opened()], "2026-12-08T04:00:00+00:00")

    def test_close_without_open_is_not_a_valid_simulated_trade(self):
        with self.assertRaisesRegex(ValueError, "CLOSE"):
            audit_lifecycle([signal()], [{
                "event": "CLOSE", "tradeId": "trade-1",
                "reason": "SAMPLED_STOP_TOUCH",
                "simulatedGrossRBeforeFeesSwaps": -1,
                "atUTC": OPEN,
            }], START)


if __name__ == "__main__":
    unittest.main()
