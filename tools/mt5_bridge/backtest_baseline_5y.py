"""Local chronological baseline backtest for VERIFIED HFM MT5 XAUUSDc history.

Research only: M15 EMA20/50 cross + last *closed* H1 EMA50 trend;
next M15 bar open entry; M15 ATR14 stop 1.5x; target 2R; hold <=24 bars.
Includes historical MT5 spread samples, caller-assumed slippage and fees.
Uses no MT5 APIs, no order_send, no network; does not model true tick bid/ask,
swap, commission, partial fills or order queue. Results in R, not USD.
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
from datetime import datetime
from pathlib import Path

from audit_5y_history import inspect, timestamp

M15_SECONDS = 900
H1_SECONDS = 3600


def shift_years(dt: datetime, years: int) -> datetime:
    try:
        return dt.replace(year=dt.year + years)
    except ValueError:
        return dt.replace(year=dt.year + years, day=28)


def ema(value: float, previous: float | None, period: int) -> float:
    return value if previous is None else previous + (2 / (period + 1)) * (value - previous)


def summarize(trades: list[dict]) -> dict:
    n = len(trades)
    wins = [x["r"] for x in trades if x["r"] > 0]
    losses = [x["r"] for x in trades if x["r"] < 0]
    net = sum(x["r"] for x in trades)
    equity, peak, dd = 0.0, 0.0, 0.0
    for trade in trades:
        equity += trade["r"]
        peak = max(peak, equity)
        dd = max(dd, peak - equity)
    return {
        "trades": n,
        "winRatePct": round(len(wins) / n * 100, 2) if n else None,
        "netR": round(net, 3),
        "expectancyR": round(net / n, 4) if n else None,
        "profitFactor": round(sum(wins) / -sum(losses), 3) if losses else None,
        "maxDrawdownR": round(dd, 3),
        "gapExits": sum(1 for x in trades if x["exitReason"] == "GAP_OPEN"),
        "bothTouchedStopFirst": sum(1 for x in trades if x["exitReason"] == "BOTH_STOP_FIRST"),
        "comment": "No trades / no losses means the corresponding statistic is not estimable.",
    }


def run_backtest(payload: dict, slippage_points: float, extra_spread_points: float = 0) -> dict:
    if not all(math.isfinite(x) and x >= 0 for x in (slippage_points, extra_spread_points)):
        raise ValueError("Slippage / tambahan spread harus finite dan >= 0.")
    audit = inspect(payload)
    if audit["status"] != "PASS":
        raise ValueError("Audit integrity FAIL: backtest tidak dapat dijalankan.")
    spec = payload.get("specification", {})
    point = spec.get("point") if isinstance(spec, dict) else None
    if type(point) not in (float, int) or not math.isfinite(point) or point <= 0:
        raise ValueError("specification.point MT5 tidak valid.")
    m15 = payload["timeframes"]["M15"]
    h1 = payload["timeframes"]["H1"]
    if len(m15) < 250 or len(h1) < 100:
        raise ValueError("Candle minimum belum mencukupi.")
    start = timestamp(payload["from"])
    split1, split2 = shift_years(start, 3), shift_years(start, 4)
    end = timestamp(payload["to"])
    if not start < split1 < split2 < end:
        raise ValueError("Periode 5 tahun diperlukan untuk partisi 3+1+1.")
    spread_add = extra_spread_points * point
    slip = slippage_points * point
    h_index = 0
    h_ema = None
    h_count = 0
    h_latest_close = None
    h_latest_ts = None
    fast = slow = prev_fast = prev_slow = None
    atr = None
    prev_close = None
    m_count = 0
    pending = None
    position = None
    trades = []
    skipped_gap_signals = 0
    large_gaps = 0

    def close_position(pos: dict, exit_price: float, reason: str, dt: datetime):
        nonlocal position
        r_multiple = (exit_price - pos["entry"]) / pos["risk"] * pos["direction"]
        trades.append({
            "entryTime": pos["time"].isoformat(),
            "exitTime": dt.isoformat(),
            "direction": "BUY" if pos["direction"] == 1 else "SELL",
            "entry": round(pos["entry"], 6),
            "exit": round(exit_price, 6),
            "riskPrice": round(pos["risk"], 6),
            "r": round(r_multiple, 6),
            "exitReason": reason,
        })
        position = None

    prev_t = None
    for i, b in enumerate(m15):
        t = timestamp(b["time"])
        closed = t.timestamp() + M15_SECONDS
        dt_close = datetime.fromtimestamp(closed, tz=t.tzinfo)
        interval = (t - prev_t).total_seconds() if prev_t is not None else M15_SECONDS
        is_gap = interval > M15_SECONDS
        if interval > 3 * M15_SECONDS:
            large_gaps += 1
        bid_open, hi, lo, bid_close = (float(b[k]) for k in ("open", "high", "low", "close"))
        historical_spread = float(b["spreadPoints"]) * point + spread_add
        executed_spread = historical_spread
        exited_this_bar = False
        entered_this_bar = False

        # The signal is from the prior CLOSED M15 candle. Skip non-contiguous entry.
        if pending is not None:
            if is_gap:
                skipped_gap_signals += 1
            else:
                direction, signal_atr, signal_time = pending
                raw_entry = bid_open + executed_spread if direction == 1 else bid_open
                entry = raw_entry + slip * direction
                risk = signal_atr * 1.5
                if risk > max(executed_spread + 2 * slip, 0) and risk > 0:
                    position = {
                        "direction": direction, "entry": entry, "risk": risk,
                        "stop": entry - direction * risk,
                        "target": entry + direction * 2 * risk,
                        "time": t, "barsHeld": 0,
                    }
                    entered_this_bar = True
            pending = None

        if position is not None:
            pos = position
            side = pos["direction"]
            # For BUY, candle OHLC is Bid; for SELL, ask is approximated
            # using *this bar's* MT5 spread observation (not historical tick asks).
            op = bid_open if side == 1 else bid_open + executed_spread
            high = hi if side == 1 else hi + executed_spread
            low = lo if side == 1 else lo + executed_spread
            finish = bid_close if side == 1 else bid_close + executed_spread
            stopped_at_open = (op <= pos["stop"]) if side == 1 else (op >= pos["stop"])
            target_at_open = (op >= pos["target"]) if side == 1 else (op <= pos["target"])
            stop_hit = (low <= pos["stop"]) if side == 1 else (high >= pos["stop"])
            target_hit = (high >= pos["target"]) if side == 1 else (low <= pos["target"])
            if is_gap and not entered_this_bar:
                close_position(pos, op - side * slip, "GAP_OPEN", t)
                exited_this_bar = True
            elif stopped_at_open:
                close_position(pos, op - side * slip, "STOP_GAP", t)
                exited_this_bar = True
            elif target_at_open:
                close_position(pos, pos["target"] - side * slip, "TARGET_OPEN", t)
                exited_this_bar = True
            elif stop_hit:
                close_position(pos, pos["stop"] - side * slip,
                               "BOTH_STOP_FIRST" if target_hit else "STOP", dt_close)
                exited_this_bar = True
            elif target_hit:
                close_position(pos, pos["target"] - side * slip, "TARGET", dt_close)
                exited_this_bar = True
            else:
                pos["barsHeld"] += 1
                if pos["barsHeld"] >= 24:
                    close_position(pos, finish - side * slip, "TIME_EXIT", dt_close)
                    exited_this_bar = True

        # Closed H1 bars only (no future H1 trend leakage).
        while h_index < len(h1) and timestamp(h1[h_index]["time"]).timestamp() + H1_SECONDS <= closed:
            hb = h1[h_index]
            h_latest_close = float(hb["close"])
            h_ema = ema(h_latest_close, h_ema, 50)
            h_latest_ts = timestamp(hb["time"]).timestamp() + H1_SECONDS
            h_count += 1
            h_index += 1

        prev_fast, prev_slow = fast, slow
        fast = ema(bid_close, fast, 20)
        slow = ema(bid_close, slow, 50)
        tr = max(hi - lo, abs(hi - prev_close), abs(lo - prev_close)) if prev_close is not None else hi - lo
        atr = tr if atr is None else (atr * 13 + tr) / 14
        prev_close = bid_close
        m_count += 1

        if (
            position is None and pending is None and not exited_this_bar
            and m_count >= 55 and h_count >= 55
            and h_latest_ts is not None and closed - h_latest_ts <= 4 * H1_SECONDS
            and prev_fast is not None and prev_slow is not None
            and atr is not None and i + 1 < len(m15)
        ):
            crossed_buy = prev_fast <= prev_slow and fast > slow
            crossed_sell = prev_fast >= prev_slow and fast < slow
            direction = 1 if crossed_buy and h_latest_close > h_ema else (-1 if crossed_sell and h_latest_close < h_ema else 0)
            if direction:
                pending = (direction, atr, dt_close)
        prev_t = t

    if position is not None:
        b = m15[-1]
        side = position["direction"]
        last_spread = float(b["spreadPoints"]) * point + spread_add
        exit_price = float(b["close"]) + (last_spread if side == -1 else 0) - side * slip
        close_position(position, exit_price, "END_OF_DATA", timestamp(b["time"]))
    groups = {
        "train_3y": [x for x in trades if timestamp(x["entryTime"]) < split1],
        "validation_1y": [x for x in trades if split1 <= timestamp(x["entryTime"]) < split2],
        "holdout_1y": [x for x in trades if timestamp(x["entryTime"]) >= split2],
    }
    return {
        "status": "RESEARCH_ONLY",
        "strategy": "FIXED_M15_EMA20_50_CROSS_H1_EMA50_ATR14_1_5SL_2RTP",
        "method": "Fixed-parameter chronological baseline; NOT rolling walk-forward optimization.",
        "source": {"broker": "HFM", "symbol": "XAUUSDc", "mode": "LOCAL_READ_ONLY",
                   "audit": "PASS", "requestedFrom": start.isoformat(), "requestedTo": end.isoformat()},
        "assumptions": {
            "point": point, "slippagePointsPerSide": slippage_points,
            "extraSpreadPointsPerSide": extra_spread_points,
            "historicalSpread": "M15 bar spreadPoints approximates executable Ask; no tick-level bid/ask.",
            "feesNotModeled": ["commission", "swap", "financing", "market impact", "partial fill"],
            "gaps": "Open positions exit at next observed bar open; missing intrabar path unknown.",
            "ambiguousBar": "Both SL and TP reached in one candle => SL first.",
            "units": "Risk-normalized R; not dollar profits or percentage equity.",
            "noLookahead": "H1 bars are read only after close; signal on M15 close; fill next M15 open.",
        },
        "periods": {
            "train_3y": {"from": start.isoformat(), "toExclusive": split1.isoformat()},
            "validation_1y": {"from": split1.isoformat(), "toExclusive": split2.isoformat()},
            "holdout_1y": {"from": split2.isoformat(), "toExclusive": end.isoformat()},
        },
        "statistics": {name: summarize(items) for name, items in groups.items()},
        "overall": summarize(trades),
        "dataGapsM15Over45m": large_gaps,
        "signalsSkippedDueToGaps": skipped_gap_signals,
        "tradeLog": trades,
        "limitations": [
            "The input does not provide tick bid/ask, commission, swap or slippage observed at trade times.",
            "Backtest is not a verified live entry signal or evidence of future profitability.",
            "Inspect gaps, DST offset, spread assumptions and sample size before using results.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="HFM local backtest (non-trading)")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--slippage-points", type=float, required=True,
                        help="Assumed additional adverse slippage points PER SIDE; test multiple settings")
    parser.add_argument("--extra-spread-points", type=float, default=0.0,
                        help="Additional stressed spread points beyond bar spread")
    args = parser.parse_args()
    try:
        with gzip.open(args.input, "rt", encoding="utf-8") as fh:
            data = json.load(fh)
        result = run_backtest(data, args.slippage_points, args.extra_spread_points)
    except (OSError, ValueError, EOFError, KeyError, TypeError, json.JSONDecodeError) as exc:
        raise SystemExit(f"BACKTEST GAGAL: {exc}")
    print("BACKTEST:", result["status"])
    print("METHOD:", result["method"])
    for name, stats in result["statistics"].items():
        print(f"{name}: {stats['trades']} trades | WR {stats['winRatePct']}% "
              f"| net {stats['netR']}R | PF {stats['profitFactor']} "
              f"| DD {stats['maxDrawdownR']}R")
    print("TOTAL:", result["overall"]["trades"], "trades",
          "| net", result["overall"]["netR"], "R")
    print("GAP M15 >45 menit:", result["dataGapsM15Over45m"])
    print("Sinyal terlewat karena gap:", result["signalsSkippedDueToGaps"])
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False),
                           encoding="utf-8")
    print("REPORT:", args.report)
    print("PERINGATAN: Ini riset memakai perkiraan spread/slippage, bukan eksekusi broker.")


if __name__ == "__main__":
    main()
