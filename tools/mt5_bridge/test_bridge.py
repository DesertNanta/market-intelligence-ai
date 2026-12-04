"""Unit tests for the HFM bridge with fake MT5 objects; never touch real trades."""
from __future__ import annotations

import json
import math
import os
import unittest
from unittest.mock import patch
from datetime import datetime, timezone
from types import SimpleNamespace

from bridge import (
    BAR_REQUEST_COUNT, HOST, PORT, SYMBOL, TIMEFRAMES,
    Mt5Service, fail_snapshot, is_allowed_origin, read_snapshot,
)


FIXED = datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc).timestamp()


class FakeMt5:
    TIMEFRAME_M5 = 5
    TIMEFRAME_M15 = 15
    TIMEFRAME_H1 = 60
    TIMEFRAME_H4 = 240

    def __init__(self) -> None:
        self.calls: list[tuple] = []
        self.tick_stamp = FIXED - 1
        self.server = "HFMarketsSV-Live Server"
        self.connected = True
        self.symbol_visible = True
        self.candle_corruption = False
        self.initialized = False

    def initialize(self, **kwargs):
        self.calls.append(("initialize", kwargs))
        self.initialized = True
        return True

    def shutdown(self):
        self.calls.append(("shutdown",))

    def terminal_info(self):
        self.calls.append(("terminal_info",))
        return SimpleNamespace(connected=self.connected)

    def account_info(self):
        self.calls.append(("account_info",))
        return SimpleNamespace(server=self.server, company="HF Markets",
                               login=12345678, balance=99999, equity=1)

    def symbol_info(self, symbol):
        self.calls.append(("symbol_info", symbol))
        if symbol != SYMBOL:
            return None
        return SimpleNamespace(visible=self.symbol_visible, point=0.01,
                               trade_tick_size=0.01, trade_stops_level=150,
                               trade_contract_size=1, volume_min=0.01,
                               volume_step=0.01, digits=2)

    def symbol_info_tick(self, symbol):
        self.calls.append(("symbol_info_tick", symbol))
        return SimpleNamespace(bid=3772.10, ask=3772.25,
                               time_msc=int(self.tick_stamp * 1000))

    def copy_rates_from_pos(self, symbol, timeframe, start, count):
        self.calls.append(("copy_rates_from_pos", symbol, timeframe, start, count))
        assert start == 0 and count == BAR_REQUEST_COUNT
        seconds = timeframe * 60
        raw = []
        for i in range(count):
            t = int(FIXED - (count-i)*seconds + seconds/2)
            row = {
                "time": t,
                "open": 3760.0 + i * 0.02,
                "high": 3761.0 + i * 0.02,
                "low": 3759.0 + i * 0.02,
                "close": 3760.5 + i * 0.02,
                "tick_volume": 120+i,
            }
            raw.append(row)
        if self.candle_corruption:
            raw[4]["high"] = 1.0
        return raw

    def order_send(self, *_args, **_kwargs):
        raise AssertionError("Bridge must never send an MT5 order!")


class HfmBridgeTests(unittest.TestCase):
    def test_allowed_web_origins_are_exact_and_reject_unrelated_hosts(self):
        self.assertTrue(is_allowed_origin(
            "https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app"))
        self.assertTrue(is_allowed_origin(
            "https://market-intelligence-66foi9yxt-ashnelmuhammad-5508.vercel.app"))
        self.assertTrue(is_allowed_origin("http://localhost:3000"))
        self.assertFalse(is_allowed_origin(None))
        self.assertFalse(is_allowed_origin("https://evil.example"))
        self.assertFalse(is_allowed_origin(
            "https://market-intelligence-evil-ashnelmuhammad-5508.vercel.app.attacker.io"))
        self.assertFalse(is_allowed_origin(
            "https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app.evil.com"))
        self.assertEqual(HOST, "127.0.0.1")
        self.assertEqual(PORT, 8765)

    def test_verified_snapshot_contains_only_symbol_market_data(self):
        mt5 = FakeMt5()
        snap = read_snapshot(mt5, FIXED)
        self.assertEqual(snap["status"], "LIVE")
        self.assertTrue(snap["brokerVerified"])
        self.assertEqual(snap["symbol"], "XAUUSDc")
        self.assertEqual(snap["mode"], "LOCAL_READ_ONLY")
        self.assertEqual(snap["quote"]["bid"], 3772.10)
        self.assertEqual(snap["quote"]["ask"], 3772.25)
        self.assertEqual(snap["specification"]["minimumStopDistancePrice"], 1.5)
        self.assertEqual(set(snap["timeframes"]), set(TIMEFRAMES))
        for tf in snap["timeframes"].values():
            self.assertEqual(len(tf["bars"]), 240)
            self.assertEqual(tf["volumeKind"], "MT5_TICK_VOLUME_NOT_TRADED_LOTS")
            self.assertLessEqual(
                datetime.fromisoformat(tf["bars"][-1]["time"].replace("Z", "+00:00")).timestamp()
                + tf["intervalSeconds"], FIXED)
        output = json.dumps(snap).lower()
        for private in ("12345678", "99999", "balance", "login", "position",
                        "password", "token", "equity", "order_send"):
            self.assertNotIn(private, output)
        self.assertFalse(any(name == "order_send" for name, *_ in mt5.calls))

    def test_broker_other_than_hfm_fails_closed(self):
        mt5 = FakeMt5()
        mt5.server = "TotallyDifferentBroker"
        def other():
            return SimpleNamespace(server=mt5.server, company="Other Brokerage")
        mt5.account_info = other
        snap = read_snapshot(mt5, FIXED)
        self.assertEqual(snap["status"], "BROKER_MISMATCH")
        self.assertFalse(snap["brokerVerified"])
        self.assertIsNone(snap["quote"])

    def test_missing_symbol_is_not_guessed_or_automatically_added(self):
        mt5 = FakeMt5()
        mt5.symbol_visible = False
        snap = read_snapshot(mt5, FIXED)
        self.assertEqual(snap["status"], "SYMBOL_UNAVAILABLE")
        self.assertIsNone(snap["quote"])
        self.assertFalse(any(name == "symbol_select" for name, *_ in mt5.calls))

    def test_old_tick_is_not_live(self):
        mt5 = FakeMt5()
        mt5.tick_stamp = FIXED - 120
        snap = read_snapshot(mt5, FIXED)
        self.assertEqual(snap["status"], "STALE")
        self.assertGreater(snap["quote"]["tickAgeSeconds"], 15)

    def test_hfm_plus_two_hour_tick_requires_explicit_verified_offset(self):
        mt5 = FakeMt5()
        mt5.tick_stamp = FIXED + 7200 - 1
        with patch.dict(os.environ, {"HFM_MT5_TICK_CLOCK_OFFSET_HOURS": ""}):
            result = read_snapshot(mt5, FIXED)
        self.assertEqual(result["status"], "CLOCK_MISMATCH")
        self.assertEqual(result["quote"]["clockBasis"], "RAW_MT5_TICK_TIME")
        self.assertIsNone(result["quote"]["clockOffsetHours"])
        self.assertLess(result["quote"]["rawTickAgeSeconds"], -7190)
        self.assertTrue(any("+2 jam" in item for item in result["warnings"]))
        # Do NOT silently approve trades: correction is operator-controlled
        # and only changes the read-only market data status.
        with patch.dict(os.environ, {"HFM_MT5_TICK_CLOCK_OFFSET_HOURS": "2"}):
            corrected = read_snapshot(mt5, FIXED)
        self.assertEqual(corrected["status"], "LIVE")
        self.assertEqual(corrected["quote"]["clockOffsetHours"], 2)
        self.assertEqual(corrected["quote"]["clockBasis"], "EXPLICIT_LOCAL_OFFSET")
        self.assertAlmostEqual(corrected["quote"]["tickAgeSeconds"], 1, places=1)
        self.assertGreater(corrected["quote"]["rawTickAgeSeconds"], -7201)
        self.assertFalse(any("order" in k.lower() for k in corrected))

    def test_auto_calibrates_only_after_two_advancing_fresh_hfm_ticks(self):
        mt5 = FakeMt5()
        svc = Mt5Service(mt5)
        with patch.dict(os.environ, {"HFM_MT5_TICK_CLOCK_OFFSET_HOURS": ""}):
            mt5.tick_stamp = FIXED + 7200 - 1
            with patch("bridge.time.time", return_value=FIXED):
                first = svc.get()
            self.assertEqual(first["status"], "CLOCK_MISMATCH")
            self.assertEqual(first["quote"]["clockBasis"], "RAW_MT5_TICK_TIME")
            mt5.tick_stamp = FIXED + 7200 + 4
            with patch("bridge.time.time", return_value=FIXED + 5):
                second = svc.get()
            self.assertEqual(second["status"], "LIVE")
            self.assertEqual(second["quote"]["clockOffsetHours"], 2)
            self.assertEqual(second["quote"]["clockBasis"],
                             "AUTO_TWO_ADVANCING_TICKS")
            self.assertAlmostEqual(second["quote"]["tickAgeSeconds"], 1, places=1)
            self.assertFalse(any(x[0] == "order_send" for x in mt5.calls))

    def test_auto_never_accepts_static_or_stale_or_changed_clock_offset(self):
        mt5 = FakeMt5()
        svc = Mt5Service(mt5)
        with patch.dict(os.environ, {"HFM_MT5_TICK_CLOCK_OFFSET_HOURS": ""}):
            mt5.tick_stamp = FIXED + 7200 - 1
            with patch("bridge.time.time", return_value=FIXED):
                self.assertEqual(svc.get()["status"], "CLOCK_MISMATCH")
            with patch("bridge.time.time", return_value=FIXED + 5):
                self.assertNotEqual(svc.get()["status"], "LIVE",
                                    "One stale/static tick cannot calibrate")
            mt5.tick_stamp = FIXED + 7200 + 9
            with patch("bridge.time.time", return_value=FIXED + 10):
                self.assertEqual(svc.get()["status"], "LIVE")
            # Server changes clock offset: must stop LIVE until confirmed again
            mt5.tick_stamp = FIXED + 10800 + 14
            with patch("bridge.time.time", return_value=FIXED + 15):
                self.assertNotEqual(svc.get()["status"], "LIVE")
            mt5.tick_stamp = FIXED + 10800 + 19
            with patch("bridge.time.time", return_value=FIXED + 20):
                snap = svc.get()
            self.assertEqual(snap["status"], "LIVE")
            self.assertEqual(snap["quote"]["clockOffsetHours"], 3)

    def test_wrong_clock_override_never_makes_a_stale_quote_live(self):
        mt5 = FakeMt5()
        mt5.tick_stamp = FIXED + 7200 - 60
        with patch.dict(os.environ, {"HFM_MT5_TICK_CLOCK_OFFSET_HOURS": "2"}):
            stale = read_snapshot(mt5, FIXED)
        self.assertEqual(stale["status"], "STALE")
        self.assertAlmostEqual(stale["quote"]["tickAgeSeconds"], 60, places=1)
        with patch.dict(os.environ, {"HFM_MT5_TICK_CLOCK_OFFSET_HOURS": "3"}):
            wrong = read_snapshot(mt5, FIXED)
        self.assertEqual(wrong["status"], "STALE")

    def test_reject_invalid_offset_configuration(self):
        mt5 = FakeMt5()
        for invalid in ("abc", "15", "2.5"):
            with patch.dict(os.environ, {"HFM_MT5_TICK_CLOCK_OFFSET_HOURS": invalid}):
                with self.assertRaises(ValueError):
                    read_snapshot(mt5, FIXED)

    def test_forming_candle_excluded_and_corrupt_ohlc_fails_closed(self):
        mt5 = FakeMt5()
        mt5.candle_corruption = True
        snap = read_snapshot(mt5, FIXED)
        self.assertEqual(snap["status"], "PARTIAL")
        self.assertEqual(snap["timeframes"], {})
        self.assertTrue(snap["warnings"])

    def test_disconnected_terminal_returns_no_quote(self):
        mt5 = FakeMt5()
        mt5.connected = False
        snap = read_snapshot(mt5, FIXED)
        self.assertEqual(snap["status"], "OFFLINE")
        self.assertIsNone(snap["quote"])

    def test_bridge_service_never_calls_trade_function(self):
        mt5 = FakeMt5()
        service = Mt5Service(mt5)
        try:
            first = service.get()
            self.assertIn(first["status"], ("LIVE", "STALE", "PARTIAL"))
            self.assertTrue(service.initialized)
            self.assertFalse(any(name == "order_send" for name, *_ in mt5.calls))
        finally:
            mt5.shutdown()

    def test_desktop_watcher_is_supervised_and_optional_on_windows(self):
        from bridge import start_desktop_monitor

        with patch("bridge.platform.system", return_value="Windows"):
            with patch("bridge.shutil.which", return_value="node.exe"):
                with patch("bridge.subprocess.Popen") as popen:
                    child = start_desktop_monitor()
                    self.assertIs(child, popen.return_value)
                    args, kwargs = popen.call_args
                    self.assertIn("--experimental-strip-types", args[0])
                    self.assertIn("background-monitor-v4.mjs", args[0][2])
                    self.assertEqual(kwargs["stdin"], -3)
                    self.assertEqual(kwargs["stdout"], -3)
                    self.assertEqual(kwargs["stderr"], -3)
                    self.assertNotIn("order_send", repr(args))

    def test_desktop_watcher_fails_closed_on_linux_or_opt_out(self):
        from bridge import start_desktop_monitor

        with patch("bridge.platform.system", return_value="Linux"):
            with patch("bridge.subprocess.Popen") as popen:
                self.assertIsNone(start_desktop_monitor())
                popen.assert_not_called()
        with patch("bridge.platform.system", return_value="Windows"):
            with patch.dict(os.environ, {"HFM_V4_DISABLE_BACKGROUND_MONITOR": "1"}):
                with patch("bridge.subprocess.Popen") as popen:
                    self.assertIsNone(start_desktop_monitor())
                    popen.assert_not_called()

    def test_no_nan_can_escape_json_when_invalid_prices(self):
        raw = fail_snapshot("Data tidak tersedia", FIXED)
        self.assertIsNone(raw["quote"])
        self.assertNotIn("NaN", json.dumps(raw, allow_nan=False))
        self.assertTrue(math.isfinite(FIXED))


if __name__ == "__main__":
    unittest.main()
