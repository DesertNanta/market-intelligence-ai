"""Offline only regression tests for the Windows research-only one-click launcher."""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
import tempfile
import time
import unittest
from unittest.mock import patch

import launcher


class LauncherTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.research = root / "original" / "tools" / "mt5_bridge"
        self.web = root / "market-intelligence-ai-v2-web" / "apps" / "web"
        self.research.mkdir(parents=True)
        self.web.mkdir(parents=True)
        for filename in launcher.REQUIRED:
            target = self.research / filename
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("synthetic offline placeholder\n", encoding="utf-8")
        (self.web / "package.json").write_text(
            json.dumps({"name": "market-intelligence-web"}), encoding="utf-8")
        observer = self.web / "scripts" / "hfm-intraday-background.mjs"
        observer.parent.mkdir(parents=True, exist_ok=True)
        observer.write_text("// synthetic Node observer placeholder\n", encoding="utf-8")
        self.config = {
            "researchDir": str(self.research),
            "webDir": str(self.web),
            "tickOffsetHours": 2,
            "mt5Executable": None,
        }

    def test_valid_explicit_cohort_and_web_no_cohort_creation(self):
        validated = launcher.validate_config(self.config)
        self.assertEqual(validated["tickOffsetHours"], 2)
        self.assertTrue((self.research / "HFM_XAUUSDc_V2A_paper_events.jsonl").exists())
        self.assertEqual(validated["version"], launcher.VERSION)

    def test_reject_missing_original_manifest_or_original_journal(self):
        for missing in (
            "HFM_XAUUSDc_V2A_forward_manifest.json",
            "HFM_XAUUSDc_V2A_signal_decisions.jsonl",
            "HFM_XAUUSDc_V2A_paper_events.jsonl",
        ):
            with self.subTest(missing=missing):
                target = self.research / missing
                target.unlink()
                with self.assertRaisesRegex(ValueError, "Berkas asli HFM"):
                    launcher.validate_config(self.config)
                self.assertFalse(target.exists())
                target.write_text("{}\n", encoding="utf-8")

    def test_reject_unknown_web_and_unverified_clock_offset(self):
        cfg = dict(self.config)
        cfg["tickOffsetHours"] = 40
        with self.assertRaisesRegex(ValueError, "Offset tick"):
            launcher.validate_config(cfg)
        cfg["tickOffsetHours"] = None
        self.assertIsNone(launcher.validate_config(cfg)["tickOffsetHours"])
        (self.web / "package.json").write_text('{"name":"other-project"}')
        with self.assertRaisesRegex(ValueError, "Web folder"):
            launcher.validate_config(cfg)

    def test_reject_non_mt5_exe_when_autostart_configured(self):
        wrong = self.research / "not_mt5.exe"
        wrong.write_text("test")
        cfg = {**self.config, "mt5Executable": str(wrong)}
        with self.assertRaisesRegex(ValueError, "terminal64.exe"):
            launcher.validate_config(cfg)

    def test_fresh_supervisor_requires_recent_heartbeat_and_expected_phase(self):
        now = time.time()
        active = {"version": launcher.VERSION, "phase": "RUNNING",
                  "heartbeatEpoch": now}
        self.assertTrue(launcher.supervisor_is_fresh(active))
        self.assertFalse(launcher.supervisor_is_fresh(
            {**active, "heartbeatEpoch": now - 60}))
        self.assertFalse(launcher.supervisor_is_fresh({**active, "phase": "STOPPED"}))
        self.assertFalse(launcher.supervisor_is_fresh({**active, "version": "other"}))

    def test_atomic_status_keeps_valid_json_and_stop_token(self):
        path = Path(self.tmp.name) / "status.json"
        launcher.atomic_json(path, {"runId": "synthetic", "phase": "RUNNING"})
        self.assertEqual(launcher.read_json(path)["runId"], "synthetic")
        self.assertEqual(list(path.parent.glob("status.json.*.tmp")), [])

    def test_existing_manual_lock_never_deleted_or_owned_by_launcher(self):
        lock = self.research / ".HFM_XAUUSDc_V2A_signal.lock"
        lock.write_text("synthetic existing manual process")
        with patch.object(launcher, "running_research_scripts", return_value=set()), \
             patch.object(launcher, "is_local_port_open", return_value=False):
            external, notes = launcher.preflight_and_external(self.config)
        self.assertIn("forward_v2_signal_monitor.py", external)
        self.assertTrue(lock.exists())
        self.assertIn("lock sudah ada", " ".join(notes))
        self.assertEqual(lock.read_text(), "synthetic existing manual process")

    def test_port_8765_other_service_causes_fail_closed(self):
        with patch.object(launcher, "running_research_scripts", return_value=set()), \
             patch.object(launcher, "is_local_port_open", side_effect=lambda p: p == 8765), \
             patch.object(launcher, "bridge_is_valid", return_value=False):
            with self.assertRaisesRegex(RuntimeError, "tidak terverifikasi"):
                launcher.preflight_and_external(self.config)

    def test_intraday_conflicting_local_port_is_fail_closed(self):
        with patch.object(launcher, "running_research_scripts", return_value=set()), \
             patch.object(launcher, "is_local_port_open",
                          side_effect=lambda port: port == 8766), \
             patch.object(launcher, "intraday_is_valid", return_value=False):
            with self.assertRaisesRegex(RuntimeError, "Port 8766"):
                launcher.preflight_and_external(self.config)

    def test_intraday_matching_local_port_is_external_and_not_owned(self):
        with patch.object(launcher, "running_research_scripts", return_value=set()), \
             patch.object(launcher, "is_local_port_open",
                          side_effect=lambda port: port == 8766), \
             patch.object(launcher, "intraday_is_valid", return_value=True):
            result, notices = launcher.preflight_and_external(self.config)
        self.assertIn("hfm-intraday-background.mjs", result)
        self.assertIn("tidak diduplikasi", " ".join(notices))

    def test_setup_requires_new_background_script_without_touching_old_cohort(self):
        observer = self.web / "scripts" / "hfm-intraday-background.mjs"
        observer.unlink()
        with self.assertRaisesRegex(ValueError, "Intraday background observer"):
            launcher.validate_config(self.config)
        self.assertTrue((self.research / "HFM_XAUUSDc_V2A_paper_manifest.json").exists())

    def test_never_autostart_other_mt5_when_path_missing(self):
        with patch.object(launcher, "mt5_running", return_value=False):
            with self.assertRaisesRegex(RuntimeError, "MT5 belum terbuka"):
                launcher.ensure_mt5(self.config)

    def test_cim_scan_only_uses_script_names_not_other_app_arguments(self):
        fake = subprocess.CompletedProcess(
            [], 0, stdout=json.dumps([
                'C:\\Python\\python.exe "C:\\original\\tools\\mt5_bridge\\paper_v2_quote_simulator.py" --watch',
                'C:\\Python\\python.exe other_app.py --key SECRET',
            ]), stderr="")
        with patch.object(launcher, "is_windows", return_value=True), \
             patch.object(launcher.subprocess, "run", return_value=fake):
            seen = launcher.running_research_scripts()
        self.assertEqual(seen, {"paper_v2_quote_simulator.py"})

    def test_only_launcher_owned_children_have_pids(self):
        class MockProcess:
            pid = 1234
            def poll(self):
                return None
        snapshot = launcher.process_state({"collector": MockProcess()}, {"signal"})
        self.assertTrue(snapshot["collector"]["ownedByLauncher"])
        self.assertFalse(snapshot["signal"]["ownedByLauncher"])
        self.assertIsNone(snapshot["signal"]["pid"])

    def test_no_trading_order_calls_in_supervisor_source(self):
        source = Path(launcher.__file__).read_text(encoding="utf-8")
        for forbidden in ("order_send(", "positions_get(", "account_login(",
                          ".unlink(lock_path)", "taskkill", "Stop-Process"):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
