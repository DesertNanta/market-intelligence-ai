"""Phase 4.3 reliability tests: deterministic, no broker terminal required."""
from __future__ import annotations

import unittest
from datetime import datetime, timezone

from research_paper_reliability import paper_reliability

BASE = "2026-12-08T03:15:16.182510+00:00"
CANDIDATE = "2026-12-08T03:45:05+00:00"
DEADLINE = "2026-12-08T11:15:00+00:00"


def moment(stamp: str) -> datetime:
    return datetime.fromisoformat(stamp).astimezone(timezone.utc)


def paper(opened=True):
    return {"initialized": True, "openPosition":
        {"openedAtUTC": BASE, "timeoutAtUTC": DEADLINE} if opened else None}


def audit(pending=0):
    return {"unprocessed": pending}


def health(status="PROCESS_MATCH"):
    return {"status": status}


class PaperReliabilityTests(unittest.TestCase):
    def test_second_buy_awaiting_while_first_paper_open_is_normal_queue(self):
        result = paper_reliability(
            paper(), audit(1), health(), [CANDIDATE],
            moment("2026-12-08T04:30:00+00:00"))
        self.assertEqual(result["status"], "OBSERVING")
        self.assertTrue(result["blockedByOpenPosition"])
        self.assertEqual(result["unprocessedCandidates"], 1)
        self.assertIn("CANDIDATES_WAITING_DURING_OPEN", result["flags"])
        self.assertNotIn("UNPROCESSED_WITHOUT_OPEN", result["flags"])
        self.assertIsNone(result["openDeadlineOverdueSeconds"])

    def test_open_overdue_flags_attention_without_forcing_close(self):
        result = paper_reliability(
            paper(), audit(), health(), [],
            moment("2026-12-08T11:15:23+00:00"))
        self.assertEqual(result["status"], "ATTENTION")
        self.assertIn("OPEN_PAST_DEADLINE", result["flags"])
        self.assertEqual(result["openDeadlineOverdueSeconds"], 23)
        self.assertTrue(result["openPositionPresent"])

    def test_process_not_observed_requires_attention_without_claiming_orders(self):
        result = paper_reliability(
            paper(), audit(), health("NOT_OBSERVED"), [],
            moment("2026-12-08T04:00:00+00:00"))
        self.assertEqual(result["status"], "ATTENTION")
        self.assertIn("PAPER_PROCESS_NOT_OBSERVED", result["flags"])
        self.assertNotIn("OPEN_PAST_DEADLINE", result["flags"])

    def test_unverified_process_does_not_claim_engine_hung(self):
        for status in ("UNVERIFIED", "UNKNOWN"):
            with self.subTest(status=status):
                result = paper_reliability(
                    paper(), audit(), health(status), [],
                    moment("2026-12-08T04:00:00+00:00"))
                self.assertEqual(result["status"], "UNVERIFIED")
                self.assertIn("PAPER_PROCESS_UNVERIFIED", result["flags"])

    def test_unprocessed_without_position_is_attention_after_60_seconds(self):
        result = paper_reliability(
            paper(False), audit(1), health(), [CANDIDATE],
            moment("2026-12-08T03:46:05+00:00"))
        self.assertEqual(result["status"], "ATTENTION")
        self.assertIn("UNPROCESSED_WITHOUT_OPEN", result["flags"])
        self.assertFalse(result["blockedByOpenPosition"])

    def test_new_candidate_grace_period_is_not_a_failure(self):
        result = paper_reliability(
            paper(False), audit(1), health(), [CANDIDATE],
            moment("2026-12-08T03:45:35+00:00"))
        self.assertEqual(result["status"], "OBSERVING")
        self.assertIn("NEW_CANDIDATES_PENDING", result["flags"])

    def test_empty_cohort_and_zero_pending(self):
        result = paper_reliability({"initialized": False, "openPosition": None},
            audit(), health("UNKNOWN"), [], moment("2026-12-08T04:30:00+00:00"))
        self.assertEqual(result["status"], "UNINITIALIZED")
        self.assertEqual(result["flags"], [])
        self.assertIsNone(result["oldestUnprocessedAtUTC"])

    def test_reject_incoherent_pending_count_and_future_timestamp(self):
        with self.assertRaisesRegex(ValueError, "tidak cocok"):
            paper_reliability(paper(), audit(2), health(), [CANDIDATE],
                moment("2026-12-08T04:30:00+00:00"))
        with self.assertRaisesRegex(ValueError, "masa depan"):
            paper_reliability(paper(), audit(1), health(), [CANDIDATE],
                moment("2026-12-08T03:00:00+00:00"))

    def test_no_timeout_cannot_invent_deadline(self):
        p = paper()
        p["openPosition"].pop("timeoutAtUTC")
        result = paper_reliability(p, audit(), health(), [],
            moment("2026-12-08T14:00:00+00:00"))
        self.assertEqual(result["status"], "OBSERVING")
        self.assertIsNone(result["openDeadlineAtUTC"])
        self.assertIsNone(result["openDeadlineOverdueSeconds"])


if __name__ == "__main__":
    unittest.main()
