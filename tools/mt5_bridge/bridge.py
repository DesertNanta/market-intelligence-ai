"""HFM XAUUSDc MT5 loopback market-data bridge, deliberately READ ONLY.

No order_send, login, account balance, positions, API credentials, or remote writes.
Windows MT5 terminal and MetaTrader5 Python package are required at runtime.
"""
from __future__ import annotations

import json
import math
import os
import re
import platform
import shutil
import subprocess
from pathlib import Path
import threading
import time
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

HOST = "127.0.0.1"
PORT = 8765
SYMBOL = "XAUUSDc"
TIMEFRAMES = {"M5": (300, "TIMEFRAME_M5"), "M15": (900, "TIMEFRAME_M15"),
              "H1": (3600, "TIMEFRAME_H1"), "H4": (14400, "TIMEFRAME_H4")}
BAR_REQUEST_COUNT = 270
MAX_BARS = 240
TICK_MAX_AGE_SECONDS = 15
ALLOWED_ORIGINS = {
    "https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
}
PREVIEW_PATTERN = re.compile(
    r"^https://market-intelligence-[a-z0-9]+-ashnelmuhammad-5508\.vercel\.app$"
)


def is_allowed_origin(origin: str | None) -> bool:
    return bool(origin and (origin in ALLOWED_ORIGINS or PREVIEW_PATTERN.fullmatch(origin)))


def timestamp_iso(seconds: float) -> str:
    return datetime.fromtimestamp(seconds, tz=timezone.utc).isoformat().replace("+00:00", "Z")


def fail_snapshot(reason: str, now: float, status: str = "OFFLINE") -> dict[str, Any]:
    return {
        "version": "HFM_MT5_BRIDGE_V1",
        "broker": "HFM",
        "platform": "MT5",
        "symbol": SYMBOL,
        "mode": "LOCAL_READ_ONLY",
        "brokerVerified": False,
        "status": status,
        "generatedAt": timestamp_iso(now),
        "quote": None,
        "specification": None,
        "timeframes": {},
        "warnings": [reason],
    }


def is_hfm_broker(account: Any) -> bool:
    # Never publish account.login, balance, equity, password, or account.server.
    server = str(getattr(account, "server", "") or "").lower()
    company = str(getattr(account, "company", "") or "").lower()
    return any(x in (server + " " + company)
               for x in ("hfmarkets", "hf markets", "hotforex", "hfm"))


def finite_positive(value: Any) -> bool:
    return isinstance(value, (int, float)) and math.isfinite(value) and value > 0

def configured_tick_clock_offset_hours() -> int | None:
    """Explicit local MT5 tick timestamp offset; never auto-trust a guessed shift."""
    raw = os.environ.get("HFM_MT5_TICK_CLOCK_OFFSET_HOURS", "").strip()
    if not raw:
        return None
    try:
        hours = int(raw)
    except ValueError as exc:
        raise ValueError("HFM_MT5_TICK_CLOCK_OFFSET_HOURS harus bilangan bulat.") from exc
    if hours < -12 or hours > 14:
        raise ValueError("Offset jam tick MT5 di luar rentang yang diizinkan.")
    return hours


def possible_tick_clock_offset_hours(raw_tick_time: float, now: float) -> int | None:
    """Report only plausible whole-hour skew; never use it to authorize LIVE."""
    delta = raw_tick_time - now
    hours = round(delta / 3600)
    if hours == 0 or hours < -12 or hours > 14:
        return None
    return hours if abs(delta - hours * 3600) <= 30 else None



def extract_closed_candles(mt5: Any, symbol: str, name: str, now: float) -> dict[str, Any]:
    seconds, constant = TIMEFRAMES[name]
    timeframe = getattr(mt5, constant)
    raw = mt5.copy_rates_from_pos(symbol, timeframe, 0, BAR_REQUEST_COUNT)
    if raw is None:
        raise ValueError(name + ": histori dari terminal belum tersedia")
    candles: list[dict[str, Any]] = []
    last_epoch = 0
    # MT5 start_pos=0 includes forming candle. Require the end of the bar
    # to precede local UTC now; never let partial bars affect strategies.
    for row in sorted(raw, key=lambda x: int(x["time"])):
        t = int(row["time"])
        if t + seconds > now:
            continue
        o, h, low, c = (float(row[k]) for k in ("open", "high", "low", "close"))
        if (t <= last_epoch or not all(finite_positive(x) for x in (o, h, low, c))
                or h < max(o, low, c) or low > min(o, h, c)):
            raise ValueError(name + ": histori OHLC tidak valid")
        last_epoch = t
        # FX tick volume is NOT exchange traded volume.
        tick_volume = int(row["tick_volume"])
        if tick_volume < 0:
            raise ValueError(name + ": tick volume tidak valid")
        candles.append({
            "time": timestamp_iso(t), "open": o, "high": h,
            "low": low, "close": c, "tickVolume": tick_volume,
        })
    if not candles:
        raise ValueError(name + ": belum ada candle yang sudah ditutup")
    recent = candles[-MAX_BARS:]
    latest_age = now - (datetime.fromisoformat(recent[-1]["time"].replace("Z", "+00:00")).timestamp()
                        + seconds)
    return {
        "intervalSeconds": seconds, "volumeKind": "MT5_TICK_VOLUME_NOT_TRADED_LOTS",
        "lastCompletedAt": recent[-1]["time"], "lastCompletedAgeSeconds": round(latest_age, 1),
        "bars": recent,
    }


def read_snapshot(mt5: Any, now: float | None = None) -> dict[str, Any]:
    """Compute a fresh snapshot with only non-sensitive market data."""
    now = time.time() if now is None else now
    terminal = mt5.terminal_info()
    account = mt5.account_info()
    if terminal is None or not getattr(terminal, "connected", False) or account is None:
        return fail_snapshot("MT5 belum terhubung ke server broker.", now)
    if not is_hfm_broker(account):
        return fail_snapshot("Terminal MT5 bukan akun/server HFM yang dikenali.", now,
                             "BROKER_MISMATCH")
    info = mt5.symbol_info(SYMBOL)
    if info is None or not getattr(info, "visible", False):
        return fail_snapshot("Aktifkan simbol XAUUSDc pada Market Watch MT5.", now,
                             "SYMBOL_UNAVAILABLE")
    tick = mt5.symbol_info_tick(SYMBOL)
    if tick is None:
        return fail_snapshot("Tick XAUUSDc belum tersedia dari HFM.", now, "STALE")
    bid, ask = float(getattr(tick, "bid", 0)), float(getattr(tick, "ask", 0))
    stamp_ms = int(getattr(tick, "time_msc", 0) or 0)
    tick_time = stamp_ms / 1000 if stamp_ms > 0 else float(getattr(tick, "time", 0) or 0)
    if not finite_positive(bid) or not finite_positive(ask) or ask <= bid or tick_time <= 0:
        return fail_snapshot("Bid/Ask HFM tidak valid.", now, "STALE")
    raw_tick_time = tick_time
    offset_hours = configured_tick_clock_offset_hours()
    # HFM tick time on this user's terminal was ~+7200s vs Windows UTC,
    # although completed candle timestamps were already UTC-aligned.
    # Never silently infer and apply an offset from a single observation.
    if offset_hours is not None:
        tick_time -= offset_hours * 3600
    age = now - tick_time
    raw_age = now - raw_tick_time
    proposed_offset = possible_tick_clock_offset_hours(raw_tick_time, now)
    status = "LIVE" if -5 <= age <= TICK_MAX_AGE_SECONDS else "STALE"
    if offset_hours is None and proposed_offset is not None:
        status = "CLOCK_MISMATCH"
    points = float(getattr(info, "point", 0) or 0)
    size = float(getattr(info, "trade_tick_size", 0) or 0)
    contract = float(getattr(info, "trade_contract_size", 0) or 0)
    vol_min = float(getattr(info, "volume_min", 0) or 0)
    vol_step = float(getattr(info, "volume_step", 0) or 0)
    stops = int(getattr(info, "trade_stops_level", -1))
    digits = int(getattr(info, "digits", -1))
    if (not all(finite_positive(x) for x in (points, size, contract, vol_min, vol_step))
            or stops < 0 or digits < 0 or digits > 10):
        return fail_snapshot("Spesifikasi kontrak simbol tidak lengkap.", now,
                             "SPEC_UNAVAILABLE")
    result = {
        "version": "HFM_MT5_BRIDGE_V1",
        "broker": "HFM",
        "platform": "MT5",
        "symbol": SYMBOL,
        "mode": "LOCAL_READ_ONLY",
        "brokerVerified": True,
        "status": status,
        "generatedAt": timestamp_iso(now),
        "quote": {
            "bid": bid, "ask": ask, "spread": round(ask - bid, digits + 2),
            "tickAt": timestamp_iso(tick_time), "tickAgeSeconds": round(age, 1),
            "rawTickAt": timestamp_iso(raw_tick_time),
            "rawTickAgeSeconds": round(raw_age, 1),
            "clockOffsetHours": offset_hours,
            "clockBasis": ("EXPLICIT_LOCAL_OFFSET" if offset_hours is not None
                           else "RAW_MT5_TICK_TIME"),
        },
        "specification": {
            "digits": digits, "point": points, "tickSize": size,
            "stopsLevelPoints": stops, "minimumStopDistancePrice": round(stops * points, 10),
            "contractSizePerLot": contract, "volumeMin": vol_min, "volumeStep": vol_step,
        },
        "timeframes": {},
        "warnings": [],
    }
    # A live tick without full multi-timeframe history is still a quote, but
    # must NOT be treated as a ready-to-trade signal.
    for name in TIMEFRAMES:
        try:
            result["timeframes"][name] = extract_closed_candles(mt5, SYMBOL, name, now)
        except (ValueError, TypeError, KeyError, OverflowError, AttributeError) as exc:
            result["warnings"].append(str(exc)[:160])
    if len(result["timeframes"]) != len(TIMEFRAMES):
        result["status"] = "PARTIAL" if status == "LIVE" else "STALE"
    if status == "CLOCK_MISMATCH" and proposed_offset is not None:
        result["warnings"].append(
            f"Waktu tick MT5 berbeda {proposed_offset:+d} jam dari UTC Windows. "
            "Ini hanya kandidat offset server broker, bukan bukti harga segar. "
            "Konfirmasi waktu MT5/Windows; setelah diverifikasi, gunakan "
            "HFM_MT5_TICK_CLOCK_OFFSET_HOURS di PowerShell untuk koreksi eksplisit.")
    elif status != "LIVE":
        result["warnings"].append(
            "Waktu tick HFM tidak cocok dengan UTC; data WAIT, jangan entry.")
    if offset_hours is not None and status == "LIVE":
        result["warnings"].append(
            f"Timestamp tick dinormalisasi dari MT5 dengan offset "
            f"{offset_hours:+d} jam yang disetel secara manual. "
            "Periksa ulang saat broker mengubah jam server/DST; hanya data read-only.")
    if any(len(result["timeframes"].get(name, {}).get("bars", [])) < 200
           for name in TIMEFRAMES):
        result["warnings"].append(
            "Belum semua timeframe memiliki 200 candle lengkap untuk EMA200.")
        if result["status"] == "LIVE":
            result["status"] = "PARTIAL"
    return result


def read_historical_research_bars(
    mt5: Any, specification: dict[str, Any], now: float, days: int = 120
) -> dict[str, Any]:
    """HFM-only local OHLC with MT5 recorded bar spreads, no account fields.

    The historical spread is a bar-level observation, not bid/ask ticks.
    A bar with missing/zero spread must use an explicit price-cost floor
    in the browser simulation. No quote status is changed by this export.
    """
    if days != 120:
        raise ValueError("Rentang backtest harus 120 hari.")
    start = datetime.fromtimestamp(now, tz=timezone.utc) - timedelta(days=days)
    end = datetime.fromtimestamp(now, tz=timezone.utc)
    out: dict[str, Any] = {
        "version": "HFM_MT5_HISTORY_V1",
        "broker": "HFM", "platform": "MT5", "symbol": SYMBOL,
        "mode": "LOCAL_READ_ONLY", "brokerVerified": True,
        "status": "HISTORICAL_ONLY", "generatedAt": timestamp_iso(now),
        "daysRequested": days, "from": timestamp_iso(start.timestamp()),
        "to": timestamp_iso(now), "specification": specification,
        "timeframes": {}, "warnings": [
            "Spread historical berasal dari field candle MT5, BUKAN tick Bid/Ask asli.",
            "Jam broker/DST, news gap, fill limit, komisi, slippage dan tick path tidak dijamin oleh OHLC."
        ],
    }
    max_rows = {"M5": 45000, "M15": 16000, "H1": 4000, "H4": 1300}
    for name, (seconds, constant) in TIMEFRAMES.items():
        rows = mt5.copy_rates_range(SYMBOL, getattr(mt5, constant), start, end)
        if rows is None:
            raise ValueError(name + ": histori MT5 gagal: periksa Max. bars in chart.")
        if len(rows) > max_rows[name]:
            raise ValueError(name + ": histori terlalu panjang untuk endpoint lokal terbatas.")
        candle_list: list[dict[str, Any]] = []
        last_time = 0
        for row in sorted(rows, key=lambda v: int(v["time"])):
            epoch = int(row["time"])
            if epoch + seconds > now:
                # Forming bars are NEVER used in backtests.
                continue
            o, h, low, close = (float(row[k]) for k in
                                ("open", "high", "low", "close"))
            vol = int(row["tick_volume"])
            spread = int(row["spread"])
            if (epoch <= last_time or not all(finite_positive(v) for v in
                                             (o, h, low, close)) or
                    h < max(o, low, close) or low > min(o, h, close) or
                    vol < 0 or spread < 0):
                raise ValueError(name + ": candle OHLC/volume/spread tidak valid.")
            last_time = epoch
            candle_list.append({
                "time": timestamp_iso(epoch), "open": o, "high": h,
                "low": low, "close": close, "tickVolume": vol,
                "spreadPoints": spread,
            })
        # Prevent falsely reporting an extensive backtest from a few bars.
        minimum = {"M5": 3500, "M15": 1000, "H1": 300, "H4": 230}[name]
        if len(candle_list) < minimum:
            raise ValueError(
                f"{name}: hanya {len(candle_list)} candle historis. "
                "Buka chart MT5 dan tingkatkan Tools > Options > Charts > "
                "Max. bars in chart; histori server mungkin terbatas.")
        out["timeframes"][name] = candle_list
    return out


class Mt5Service:
    def __init__(self, mt5: Any) -> None:
        self.mt5 = mt5
        self.lock = threading.Lock()
        self.initialized = False
        self.cached_at = 0.0
        self.cached: dict[str, Any] | None = None
        # No permanent hour setting: require two advancing ticks with the
        # same whole-hour skew before accepting automatic UTC normalization.
        # Still assumes the Windows clock is synchronized.
        self._clock_pending: tuple[int, float, float] | None = None
        self._clock_confirmed: int | None = None

    def _auto_correct_tick_clock(self, data: dict[str, Any],
                                 now: float) -> dict[str, Any]:
        """Fail closed until TWO recent, increasing HFM ticks confirm skew."""
        if configured_tick_clock_offset_hours() is not None:
            return data  # explicit operator override wins
        quote = data.get("quote")
        if not data.get("brokerVerified") or not isinstance(quote, dict):
            self._clock_pending = None
            self._clock_confirmed = None
            return data
        try:
            raw = datetime.fromisoformat(
                quote["rawTickAt"].replace("Z", "+00:00")).timestamp()
        except (ValueError, TypeError, KeyError, AttributeError, OverflowError):
            self._clock_pending = None
            self._clock_confirmed = None
            return data
        candidate = possible_tick_clock_offset_hours(raw, now)
        if candidate is None:
            self._clock_pending = None
            self._clock_confirmed = None
            return data  # UTC-aligned or unrecognized skew; never force LIVE
        if candidate != self._clock_confirmed:
            previous = self._clock_pending
            if (previous is not None and previous[0] == candidate
                    and 1 <= now - previous[1] <= 30
                    and 0.5 <= raw - previous[2] <= 30):
                self._clock_confirmed = candidate
            else:
                self._clock_confirmed = None
                self._clock_pending = (candidate, now, raw)
                return data
        self._clock_pending = (candidate, now, raw)
        adjusted = raw - candidate * 3600
        age = now - adjusted
        if not -5 <= age <= TICK_MAX_AGE_SECONDS:
            data["status"] = "STALE"
            return data
        quote["tickAt"] = timestamp_iso(adjusted)
        quote["tickAgeSeconds"] = round(age, 1)
        quote["clockOffsetHours"] = candidate
        quote["clockBasis"] = "AUTO_TWO_ADVANCING_TICKS"
        complete = all(len(data.get("timeframes", {}).get(name, {}).get("bars", [])) >= 200
                       for name in TIMEFRAMES)
        data["status"] = "LIVE" if complete else "PARTIAL"
        data["warnings"] = [
            w for w in data.get("warnings", [])
            if not w.startswith("Waktu tick MT5 berbeda")
            and not w.startswith("Waktu tick HFM tidak cocok")
        ]
        data["warnings"].append(
            "Offset waktu tick broker dikoreksi otomatis setelah dua tick "
            "yang terus bergerak. Pastikan jam Windows tersinkron dan "
            "harga Bid/Ask sama dengan MT5. Jika server/DST berubah, "
            "kalibrasi ulang dilakukan otomatis.")
        return data


    def get_history(self) -> dict[str, Any]:
        # Force HFM read-only authentication/symbol checks before reading history.
        snapshot = self.get()
        if (not snapshot.get("brokerVerified") or
                not snapshot.get("specification")):
            raise ValueError("Terminal HFM XAUUSDc belum terverifikasi.")
        with self.lock:
            return read_historical_research_bars(
                self.mt5, snapshot["specification"], time.time(), days=120)

    def get(self) -> dict[str, Any]:
        with self.lock:
            now = time.time()
            if self.cached is not None and now - self.cached_at < 2:
                return self.cached
            if not self.initialized:
                terminal_path = os.environ.get("HFM_MT5_TERMINAL_PATH", "").strip()
                # No login/password fields are ever passed to initialize().
                self.initialized = bool(self.mt5.initialize(path=terminal_path)
                                        if terminal_path else self.mt5.initialize())
                if not self.initialized:
                    return fail_snapshot(
                        "MT5 tidak dapat dihubungkan. Pastikan terminal Windows sudah berjalan.",
                        now)
            try:
                data = read_snapshot(self.mt5, now)
                data = self._auto_correct_tick_clock(data, now)
            except (ValueError, TypeError, KeyError, AttributeError, OverflowError):
                data = fail_snapshot("Terminal gagal menyediakan data harga yang valid.", now)
            if data["status"] == "OFFLINE":
                self.mt5.shutdown()
                self.initialized = False
            self.cached = data
            self.cached_at = now
            return data


def make_handler(service: Mt5Service) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        server_version = "HFMMarketReadOnly/1.0"
        sys_version = ""

        def _valid_host(self) -> bool:
            return self.headers.get("Host", "") in {f"{HOST}:{PORT}", f"localhost:{PORT}"}

        def _response(self, code: int, payload: dict[str, Any] | None = None) -> None:
            body = (json.dumps(payload, separators=(",", ":"), allow_nan=False)
                    if payload is not None else "").encode("utf-8")
            self.send_response(code)
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Vary", "Origin")
            origin = self.headers.get("Origin")
            if is_allowed_origin(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Access-Control-Allow-Private-Network", "true")
                self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()
            if body:
                self.wfile.write(body)

        def do_OPTIONS(self) -> None:
            if not self._valid_host() or not is_allowed_origin(self.headers.get("Origin")):
                return self._response(403, {"error": "Origin/Host tidak diizinkan"})
            return self._response(204)

        def do_GET(self) -> None:
            if not self._valid_host():
                return self._response(403, {"error": "Host tidak diizinkan"})
            origin = self.headers.get("Origin")
            if origin and not is_allowed_origin(origin):
                return self._response(403, {"error": "Origin tidak diizinkan"})
            if self.path == "/v1/health":
                return self._response(200, {
                    "version": "HFM_MT5_BRIDGE_V1", "mode": "LOCAL_READ_ONLY",
                    "symbol": SYMBOL, "health": "LISTENING",
                })
            if self.path == "/v1/history":
                try:
                    return self._response(200, service.get_history())
                except (ValueError, TypeError, KeyError, AttributeError,
                        OverflowError, MemoryError) as exc:
                    # Sanitized errors only, no account or terminal credentials.
                    return self._response(422, {"error": str(exc)[:240]})
            if self.path != "/v1/snapshot":
                return self._response(404, {"error": "Endpoint tidak tersedia"})
            return self._response(200, service.get())

        def do_POST(self) -> None:
            self._response(405, {"error": "Bridge hanya dapat membaca data pasar"})

        def log_message(self, fmt: str, *args: Any) -> None:
            # Suppress incoming headers and user agent. No account data in logs.
            return

    return Handler


def start_desktop_monitor() -> subprocess.Popen[bytes] | None:
    """Start optional V4 paper watcher as a supervised child of MT5 Bridge.

    Never prevent broker bridge from starting if Node or Windows toast support
    is missing. The background monitor can be opted into from localhost Gold.
    """
    if platform.system() != "Windows" or os.environ.get(
            "HFM_V4_DISABLE_BACKGROUND_MONITOR", "") == "1":
        return None
    root = Path(__file__).resolve().parents[2]
    script = root / "tools" / "desktop" / "background-monitor-v4.mjs"
    node = shutil.which("node")
    if not node or not script.is_file():
        print("Monitor desktop tidak tersedia; Bridge HFM tetap berjalan.")
        return None
    try:
        return subprocess.Popen(
            [node, "--experimental-strip-types", str(script)],
            cwd=str(root),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, ValueError):
        print("Monitor desktop tidak dapat dimulai; Bridge tetap berjalan.")
        return None


def main() -> None:
    try:
        import MetaTrader5 as mt5
    except ImportError as exc:
        raise SystemExit("MetaTrader5 belum diinstal. Baca README bridge.") from exc
    service = Mt5Service(mt5)
    # Fixed loopback: NEVER listen on 0.0.0.0 or public/private LAN IP.
    httpd = HTTPServer((HOST, PORT), make_handler(service))
    monitor = start_desktop_monitor()
    if monitor is not None:
        print("Pemantau paper Gold lokal disiapkan (opsional, tanpa order).")
    print(f"HFM MT5 read-only market bridge: http://{HOST}:{PORT}/v1/health")
    print("Hanya XAUUSDc; tidak ada order, akun, posisi, token, atau password yang dikirim.")
    try:
        httpd.serve_forever(poll_interval=0.4)
    except KeyboardInterrupt:
        pass
    finally:
        if monitor is not None and monitor.poll() is None:
            monitor.terminate()
            try:
                monitor.wait(timeout=4)
            except subprocess.TimeoutExpired:
                monitor.kill()
                monitor.wait(timeout=3)
        httpd.server_close()
        if service.initialized:
            mt5.shutdown()


if __name__ == "__main__":
    main()
