"""Offline tests for HFM V2-A Phase 3: auto collector, health, paper stats."""
from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from auto_forward_v2_collector import (
    HEALTH_NAME, LOCK_NAME, require_original_cohort, run_cycle, write_health,
)
from forward_v2_journal import DEFAULT_JOURNAL, DEFAULT_MANIFEST
from research_monitor_health import build_monitor_health, read_collector_heartbeat
from research_paper_analytics import calculate_paper_analytics

NOW = datetime(2026, 12, 7, 15, 0, tzinfo=timezone.utc)


class Phase3Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_never_create_new_freeze_if_orig_manifest_missing(self):
        with self.assertRaisesRegex(ValueError, "Dilarang membuat freeze baru"):
            require_original_cohort(self.root)
        (self.root / DEFAULT_MANIFEST).write_text("{}")
        with self.assertRaisesRegex(ValueError, "Jurnal forward asli"):
            run_cycle(object(), self.root)
        self.assertFalse((self.root / DEFAULT_JOURNAL).exists())

    def test_auto_collector_passes_existing_paths_to_original_collect(self):
        (self.root / DEFAULT_MANIFEST).write_text("{}")
        (self.root / DEFAULT_JOURNAL).write_text("")
        expected = {"addedRows": 0, "addedByTimeframe": {"M15": 0, "H1": 0}}
        with patch("auto_forward_v2_collector.collect", return_value=expected) as collect:
            result = run_cycle(object(), self.root)
        self.assertEqual(result, expected)
        self.assertEqual(collect.call_args.args[1:],
                         (self.root, self.root / DEFAULT_MANIFEST,
                          self.root / DEFAULT_JOURNAL))
        self.assertEqual(LOCK_NAME, ".HFM_XAUUSDc_V2A_forward.lock")

    def test_heartbeat_is_atomic_and_read_only(self):
        with patch("auto_forward_v2_collector.datetime") as dt:
            dt.now.return_value = NOW
            write_health(self.root, "OK", 3)
        content = json.loads((self.root / HEALTH_NAME).read_text())
        self.assertEqual(content["status"], "OK")
        self.assertEqual(content["lastCycleAddedRows"], 3)
        self.assertFalse(content["tradeReady"])
        read = read_collector_heartbeat(self.root, NOW + timedelta(seconds=5))
        self.assertTrue(read["heartbeatFresh"])
        self.assertEqual(read["heartbeatStatus"], "OK")
        old = read_collector_heartbeat(self.root, NOW + timedelta(minutes=5))
        self.assertFalse(old["heartbeatFresh"])
        with self.assertRaisesRegex(ValueError, "tidak valid"):
            write_health(self.root, "LIVE_TRADING", 0)

    def test_health_status_requires_process_evidence_plus_lock(self):
        for name in (".HFM_XAUUSDc_V2A_signal.lock",
                     ".HFM_XAUUSDc_V2A_paper.lock"):
            (self.root / name).write_text("locked")
        result = build_monitor_health(
            self.root, {"lastCapturedAtUTC": None},
            {"lastDecision": {"observedAtUTC": NOW.isoformat()}},
            {"lastEvent": None},
            observed={"collector": False, "signal": True, "paper": False},
            injected_scan=True, now=NOW,
        )
        self.assertEqual(result["signal"]["status"], "PROCESS_MATCH")
        self.assertEqual(result["paper"]["status"], "NOT_OBSERVED")
        self.assertEqual(result["collector"]["status"], "NOT_OBSERVED")
        self.assertEqual(result["bridge"]["status"], "RESPONDING")
        self.assertNotIn("login", json.dumps(result).lower())

    def test_health_scanner_failure_means_unknown_not_offline(self):
        result = build_monitor_health(
            self.root, {}, {}, {},
            observed=None, injected_scan=True, now=NOW,
        )
        self.assertEqual(result["signal"]["status"], "UNKNOWN")
        self.assertIsNone(result["signal"]["processMatched"])

    def test_paper_empty_sample_has_no_fabricated_winrate_or_pf(self):
        metrics = calculate_paper_analytics([])
        self.assertEqual(metrics["closedPositions"], 0)
        self.assertIsNone(metrics["winRatePct"])
        self.assertIsNone(metrics["grossProfitFactor"])
        self.assertIsNone(metrics["averageGrossR"])
        self.assertFalse(metrics["sampleSufficientForReview"])
        self.assertEqual(metrics["recentClosed"], [])

    def test_paper_sample_metrics_drawdown_and_pf(self):
        rows = [
            {"closedAtUTC": (NOW + timedelta(minutes=i)).isoformat(),
             "side": "BUY" if i % 2 == 0 else "SELL",
             "reason": "SAMPLED_STOP_TOUCH",
             "grossRBeforeFeesSwaps": r}
            for i, r in enumerate([2.0, -1.0, 1.5, -0.5])
        ]
        stats = calculate_paper_analytics(rows)
        self.assertEqual(stats["closedPositions"], 4)
        self.assertEqual(stats["wins"], 2)
        self.assertEqual(stats["losses"], 2)
        self.assertEqual(stats["winRatePct"], 50)
        self.assertEqual(stats["grossProfitFactor"], 2.333333)
        self.assertEqual(stats["maxDrawdownGrossR"], 1)
        self.assertEqual(stats["totalGrossR"], 2)
        self.assertEqual(stats["recentClosed"][-1]["cumulativeGrossR"], 2)

    def test_pf_undefined_without_losses_and_curve_is_capped(self):
        row = {"closedAtUTC": NOW.isoformat(), "side": "BUY",
               "reason": "SAMPLED_TARGET_TOUCH",
               "grossRBeforeFeesSwaps": 2}
        stats = calculate_paper_analytics([row] * 60)
        self.assertIsNone(stats["grossProfitFactor"])
        self.assertTrue(stats["sampleSufficientForReview"])
        self.assertEqual(len(stats["recentClosed"]), 50)


if __name__ == "__main__":
    unittest.main()
