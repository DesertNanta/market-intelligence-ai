"""Offline checks for read-only hypothetical paper CLOSE audit."""
from __future__ import annotations

import unittest

from research_paper_exit_audit import audit_paper_exit

OPEN = "2026-12-08T03:15:16.182510+00:00"
CLOSE = "2026-12-08T03:30:00+00:00"
TIMEOUT = "2026-12-08T11:15:00+00:00"


def buy_open():
    return {
        "event": "OPEN", "atUTC": OPEN, "tradeId": "hypo-buy",
        "side": "BUY", "entryReference": 3782.28,
        "stop": 3766.89, "target": 3813.06,
        "initialRiskPrice": 15.39, "timeoutAtUTC": TIMEOUT,
    }


def buy_close(quote=3813.50, assumed=3813.47, reason="SAMPLED_TARGET_TOUCH"):
    return {
        "event": "CLOSE", "atUTC": CLOSE, "tradeId": "hypo-buy",
        "reason": reason, "exitQuoteObserved": quote, "exitPriceAssumed": assumed,
        "simulatedGrossRBeforeFeesSwaps": round((assumed - 3782.28)/15.39, 6),
    }


def sell_open():
    return {
        "event": "OPEN", "atUTC": OPEN, "tradeId": "hypo-sell",
        "side": "SELL", "entryReference": 3782.28,
        "stop": 3797.67, "target": 3751.50,
        "initialRiskPrice": 15.39, "timeoutAtUTC": TIMEOUT,
    }


def sell_close(quote=3751.49, assumed=3751.51):
    return {
        "event": "CLOSE", "atUTC": CLOSE, "tradeId": "hypo-sell",
        "reason": "SAMPLED_TARGET_TOUCH", "exitQuoteObserved": quote,
        "exitPriceAssumed": assumed,
        "simulatedGrossRBeforeFeesSwaps": round((3782.28-assumed)/15.39, 6),
    }


class PaperExitAuditTests(unittest.TestCase):
    def test_one_verified_buy_close(self):
        result = audit_paper_exit([buy_open(), buy_close()])
        self.assertEqual(result["closedPositions"], 1)
        self.assertEqual(result["arithmeticVerifiedCloses"], 1)
        self.assertEqual(result["insufficientEvidenceCloses"], 0)
        close = result["recent"][0]
        self.assertTrue(close["arithmeticVerified"])
        self.assertEqual(close["entryReference"], 3782.28)
        self.assertEqual(close["exitQuoteObserved"], 3813.50)
        self.assertEqual(close["exitPriceAssumed"], 3813.47)
        self.assertEqual(close["reason"], "SAMPLED_TARGET_TOUCH")
        self.assertGreater(close["holdingSeconds"], 0)
        self.assertNotIn("hypo-buy", str(result))
        self.assertNotIn("signalHash", str(result))

    def test_sell_close_uses_opposite_profit_direction_and_adverse_exit(self):
        result = audit_paper_exit([sell_open(), sell_close()])
        self.assertEqual(result["arithmeticVerifiedCloses"], 1)
        self.assertGreater(result["recent"][0]["grossRBeforeFeesSwaps"], 0)

    def test_waiting_open_is_not_scored_as_closed(self):
        result = audit_paper_exit([buy_open()])
        self.assertEqual(result["closedPositions"], 0)
        self.assertEqual(result["recent"], [])
        self.assertEqual(result["arithmeticVerifiedCloses"], 0)

    def test_legacy_close_without_quote_is_explicitly_unverified(self):
        old = {
            "event": "CLOSE", "atUTC": CLOSE, "tradeId": "hypo-buy",
            "reason": "SAMPLED_TARGET_TOUCH",
            "simulatedGrossRBeforeFeesSwaps": 2.0,
        }
        result = audit_paper_exit([buy_open(), old])
        self.assertEqual(result["closedPositions"], 1)
        self.assertEqual(result["arithmeticVerifiedCloses"], 0)
        self.assertEqual(result["insufficientEvidenceCloses"], 1)
        self.assertIsNone(result["recent"][0]["exitQuoteObserved"])
        self.assertFalse(result["recent"][0]["arithmeticVerified"])

    def test_wrong_reported_r_must_fail_even_with_valid_sha_chain(self):
        broken = {**buy_close(), "simulatedGrossRBeforeFeesSwaps": 2.3}
        with self.assertRaisesRegex(ValueError, "tidak sesuai"):
            audit_paper_exit([buy_open(), broken])

    def test_stop_touch_reason_must_match_observed_quote(self):
        broken = buy_close(reason="SAMPLED_STOP_TOUCH")
        with self.assertRaisesRegex(ValueError, "Alasan stop"):
            audit_paper_exit([buy_open(), broken])

    def test_target_touch_reason_must_match_observed_quote(self):
        broken = buy_close(quote=3800, assumed=3799.95)
        with self.assertRaisesRegex(ValueError, "Alasan target"):
            audit_paper_exit([buy_open(), broken])

    def test_exit_slippage_must_not_be_artificially_favourable(self):
        broken = buy_close(quote=3813.3, assumed=3813.5)
        with self.assertRaisesRegex(ValueError, "slippage"):
            audit_paper_exit([buy_open(), broken])

    def test_timeout_before_deadline_is_rejected(self):
        event = {**buy_close(reason="MAX_32_M15_ELAPSED")}
        with self.assertRaisesRegex(ValueError, "sebelum deadline"):
            audit_paper_exit([buy_open(), event])

    def test_timeout_after_deadline_is_verified(self):
        event = {**buy_close(reason="MAX_32_M15_ELAPSED"),
                 "atUTC": "2026-12-08T11:15:13+00:00"}
        result = audit_paper_exit([buy_open(), event])
        self.assertEqual(result["arithmeticVerifiedCloses"], 1)

    def test_incomplete_exit_price_is_rejected(self):
        row = buy_close()
        row.pop("exitPriceAssumed")
        with self.assertRaisesRegex(ValueError, "sebagian"):
            audit_paper_exit([buy_open(), row])

    def test_skip_and_subsequent_closes_keep_counts_and_recent_bounded(self):
        skipped = {"event": "SKIP", "atUTC": "2026-12-08T03:40:00+00:00",
                   "reason": "MISSED_PROSPECTIVE_WINDOW"}
        result = audit_paper_exit([buy_open(), buy_close(), skipped], max_recent=1)
        self.assertEqual(result["closedPositions"], 1)
        self.assertEqual(result["reasonCounts"]["SAMPLED_TARGET_TOUCH"], 1)
        self.assertEqual(result["reasonCounts"]["SAMPLED_STOP_TOUCH"], 0)
        self.assertEqual(len(result["recent"]), 1)

    def test_cannot_close_without_open_or_repeat_close(self):
        with self.assertRaisesRegex(ValueError, "OPEN"):
            audit_paper_exit([buy_close()])
        with self.assertRaisesRegex(ValueError, "OPEN"):
            audit_paper_exit([buy_open(), buy_close(), buy_close()])


if __name__ == "__main__":
    unittest.main()
