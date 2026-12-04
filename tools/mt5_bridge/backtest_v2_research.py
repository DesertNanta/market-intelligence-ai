"""HFM XAUUSDc V2-A offline execution RESEARCH on train + validation ONLY.

Frozen candidate specification from docs/HFM_V2_REGIME_PULLBACK_RESEARCH_SPEC.md.
The previously examined last year is NEVER simulated, scored, or used as a
holdout. No MT5 API, broker connection, credentials, live signals or orders.
Historical M15 bar spread approximates Ask; actual tick fills, commissions,
swap, liquidity and latency are NOT represented. Results are in R, not money.
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from audit_5y_history import inspect, timestamp
from backtest_baseline_5y import summarize
from v2_research_signals import Indicators, M15, H1, years_later, scan

SCENARIOS = (("no_extra_costs", 0.0, 0.0),
             ("reference_10_10", 10.0, 10.0),
             ("stress_25_25", 25.0, 25.0))
SEGMENTS = ("train_3y", "validation_1y")
RISK_ATR = 1.75
TARGET_R = 2.0
MAX_BARS = 32


def _at(epoch: float) -> datetime:
    return datetime.fromtimestamp(epoch, tz=timezone.utc)


def find_candidate_events(payload: dict) -> tuple[dict[int, dict], dict[str, int]]:
    """Mirror frozen closed-bar scanner rules, indexed by NEXT M15 candle.

    This derives signals only from completed M15 and completed H1 bars.
    The independent scanner output is cross-checked before simulation.
    """
    start = timestamp(payload["from"])
    train_end = years_later(start, 3)
    validation_end = years_later(start, 4)
    h1 = payload["timeframes"]["H1"]
    m15 = payload["timeframes"]["M15"]
    h_index = 0
    hi = Indicators()
    mi = Indicators()
    h_latest = None
    h_closed = None
    previous_open = None
    events: dict[int, dict] = {}
    counts = {"train_3y": 0, "validation_1y": 0}
    for i, bar in enumerate(m15):
        opened = timestamp(bar["time"])
        ended_ts = opened.timestamp() + M15
        if ended_ts >= validation_end.timestamp():
            break
        while h_index < len(h1):
            current_h1 = timestamp(h1[h_index]["time"]).timestamp()
            if current_h1 + H1 > ended_ts:
                break
            h_latest = hi.update(h1[h_index])
            h_closed = current_h1 + H1
            h_index += 1
        f = mi.update(bar)
        has_gap = previous_open is None or (opened - previous_open).total_seconds() != M15
        previous_open = opened
        if mi.count < 60 or f["prevClose"] is None or f["prevEma20"] is None:
            continue
        buy = (f["prevClose"] <= f["prevEma20"] and
               f["close"] > f["ema20"] and f["close"] > f["open"] and
               f["ema20"] > f["ema50"])
        sell = (f["prevClose"] >= f["prevEma20"] and
                f["close"] < f["ema20"] and f["close"] < f["open"] and
                f["ema20"] < f["ema50"])
        side = 1 if buy else (-1 if sell else 0)
        if side == 0 or has_gap:
            continue
        h = h_latest
        if (h is None or hi.count < 210 or h_closed is None or
                ended_ts - h_closed > H1 or h["ema50Past5"] is None or
                h["atr"] is None or h["atr"] <= 0):
            continue
        strength = abs(h["ema50"] - h["ema200"]) / h["atr"]
        if side == 1:
            regime = (h["ema50"] > h["ema200"] and h["close"] > h["ema50"] and
                      h["ema50"] > h["ema50Past5"])
            rsi = f["rsi"] is not None and 45 <= f["rsi"] <= 65
        else:
            regime = (h["ema50"] < h["ema200"] and h["close"] < h["ema50"] and
                      h["ema50"] < h["ema50Past5"])
            rsi = f["rsi"] is not None and 35 <= f["rsi"] <= 55
        if not regime or strength < 0.3 or not rsi:
            continue
        point = float(payload["specification"]["point"])
        spread = float(bar["spreadPoints"]) * point
        if f["atr"] is None or f["atr"] <= 0 or spread >= 0.2 * f["atr"]:
            continue
        segment = "train_3y" if ended_ts < train_end.timestamp() else "validation_1y"
        counts[segment] += 1
        # Signal created at current M15 close, eligible only at NEXT bar open.
        events[i + 1] = {"side": side, "atr": float(f["atr"]),
                         "signalClosedEpoch": ended_ts, "segment": segment}
    return events, counts


def exit_quote(b: dict, direction: int, point: float,
               extra_spread_points: float, field: str) -> float:
    bid = float(b[field])
    return bid if direction == 1 else bid + (float(b["spreadPoints"]) + extra_spread_points) * point


def exit_bar(position: dict, bar: dict, point: float, extra_spread_points: float,
             slip: float, gap: bool, held: int) -> tuple[float, str] | None:
    """Return exit price and reason. No tick sequence assumed.

    Both touched => SL first. A gap while a position is open closes at the
    first observed open. Favorable gaps at target fill AT target (no windfall).
    """
    d = position["direction"]
    op = exit_quote(bar, d, point, extra_spread_points, "open")
    hi = exit_quote(bar, d, point, extra_spread_points, "high")
    lo = exit_quote(bar, d, point, extra_spread_points, "low")
    cl = exit_quote(bar, d, point, extra_spread_points, "close")
    stop, target = position["stop"], position["target"]
    if gap:
        return (op - d * slip, "GAP_OPEN")
    if (op <= stop if d == 1 else op >= stop):
        return (op - d * slip, "STOP_AT_OPEN")
    if (op >= target if d == 1 else op <= target):
        return (target - d * slip, "TARGET_AT_OPEN")
    stop_touched = lo <= stop if d == 1 else hi >= stop
    target_touched = hi >= target if d == 1 else lo <= target
    if stop_touched:
        return (stop - d * slip, "BOTH_STOP_FIRST" if target_touched else "STOP")
    if target_touched:
        return (target - d * slip, "TARGET")
    if held >= MAX_BARS:
        return (cl - d * slip, "TIME_EXIT")
    return None


def simulate(payload: dict, events: dict[int, dict], slippage_points: float,
             extra_spread_points: float) -> dict:
    if not all(math.isfinite(x) and x >= 0 for x in (slippage_points, extra_spread_points)):
        raise ValueError("Invalid slippage / spread assumption.")
    start = timestamp(payload["from"])
    train_end = years_later(start, 3).timestamp()
    validation_end = years_later(start, 4).timestamp()
    point = float(payload["specification"]["point"])
    slip = slippage_points * point
    m15 = payload["timeframes"]["M15"]
    stats = {p: {"entryCandidates": 0, "skippedBusy": 0, "skippedGap": 0,
                  "skippedPeriodBoundary": 0, "skippedRiskVsCost": 0,
                  "trades": []} for p in SEGMENTS}
    active = None
    previous_open = None
    previous_bar = None
    previous_end = None
    last_segment = None

    def close(price: float, reason: str, exit_epoch: float):
        nonlocal active
        pos = active
        assert pos is not None
        r = pos["direction"] * (price - pos["entry"]) / pos["risk"]
        stats[pos["segment"]]["trades"].append({
            "entryTime": _at(pos["entered"]).isoformat(),
            "exitTime": _at(exit_epoch).isoformat(),
            "direction": "BUY" if pos["direction"] == 1 else "SELL",
            "entry": round(pos["entry"], 6),
            "exit": round(price, 6),
            "riskPrice": round(pos["risk"], 6),
            "r": round(r, 6),
            "exitReason": reason,
        })
        active = None

    for i, b in enumerate(m15):
        opened_ts = timestamp(b["time"]).timestamp()
        closed_ts = opened_ts + M15
        if closed_ts >= validation_end:
            break   # DO NOT even read or simulate the viewed holdout
        segment = "train_3y" if closed_ts < train_end else "validation_1y"
        changed = last_segment is not None and last_segment != segment
        if changed and active is not None:
            # Never carry a position or PnL from train into validation.
            price = exit_quote(previous_bar, active["direction"], point,
                               extra_spread_points, "close") - active["direction"] * slip
            close(price, "PERIOD_END", previous_end)
        is_gap = previous_open is not None and opened_ts - previous_open != M15
        signal = events.get(i)
        had_active = active is not None
        if signal is not None:
            # Count candidate only when its next bar arrives.
            row = stats[signal["segment"]]
            row["entryCandidates"] += 1
            if signal["segment"] != segment or changed:
                row["skippedPeriodBoundary"] += 1
            elif had_active:
                row["skippedBusy"] += 1
            elif is_gap or signal["signalClosedEpoch"] != opened_ts:
                row["skippedGap"] += 1
            else:
                spread = (float(b["spreadPoints"]) + extra_spread_points) * point
                risk = signal["atr"] * RISK_ATR
                if risk <= max(spread + 2 * slip, 0.0) or risk <= 0:
                    row["skippedRiskVsCost"] += 1
                else:
                    d = signal["side"]
                    # Broker input OHLC approximates bid; BUY entry pays ask.
                    entry = float(b["open"]) + (spread if d == 1 else 0.0) + d * slip
                    active = {"direction": d, "entry": entry, "risk": risk,
                              "stop": entry - d * risk,
                              "target": entry + d * risk * TARGET_R,
                              "entered": opened_ts, "segment": segment, "held": 0}
        if active is not None:
            active["held"] += 1
            outcome = exit_bar(active, b, point, extra_spread_points,
                               slip, is_gap and had_active, active["held"])
            if outcome is not None:
                price, reason = outcome
                epoch = opened_ts if reason in ("GAP_OPEN", "STOP_AT_OPEN", "TARGET_AT_OPEN") else closed_ts
                close(price, reason, epoch)
        previous_open, previous_bar, previous_end, last_segment = opened_ts, b, closed_ts, segment

    if active is not None and previous_bar is not None:
        price = exit_quote(previous_bar, active["direction"], point,
                           extra_spread_points, "close") - active["direction"] * slip
        close(price, "PERIOD_END", previous_end)

    by_period = {}
    all_trades = []
    for name in SEGMENTS:
        row = stats[name]
        trades = row.pop("trades")
        by_side = {
            side: summarize([t for t in trades if t["direction"] == side])
            for side in ("BUY", "SELL")
        }
        by_period[name] = {**row, "statistics": summarize(trades),
                           "byDirection": by_side}
        all_trades.extend(trades)
    return {"byPeriod": by_period, "overall": summarize(all_trades),
            "tradeLog": all_trades}


def analyze(payload: dict) -> dict:
    if inspect(payload)["status"] != "PASS":
        raise ValueError("Audit quality FAIL.")
    spec = payload.get("specification", {})
    point = spec.get("point") if isinstance(spec, dict) else None
    if type(point) not in (int, float) or not math.isfinite(point) or point <= 0:
        raise ValueError("Broker specification.point invalid.")
    if payload.get("broker") != "HFM" or payload.get("symbol") != "XAUUSDc":
        raise ValueError("Expected HFM XAUUSDc only.")
    events, counts = find_candidate_events(payload)
    scanner = scan(payload)
    for name in SEGMENTS:
        actual = counts[name]
        expected = scanner["periods"][name]["candidates"]
        if actual != expected:
            raise ValueError(f"Signal mismatch {name}: execution {actual}, scanner {expected}")
    results = {}
    for name, slip, spread in SCENARIOS:
        sim = simulate(payload, events, slip, spread)
        # Store per-scenario summaries only; report doesn't expose 1000s of trade rows.
        results[name] = {
            "slippagePointsPerSide": slip,
            "extraSpreadPoints": spread,
            "overall": sim["overall"],
            "byPeriod": sim["byPeriod"],
        }
    baseline = results["reference_10_10"]["byPeriod"]
    good_both = all(
        baseline[p]["statistics"]["trades"] >= 100 and
        baseline[p]["statistics"]["netR"] > 0 and
        (baseline[p]["statistics"]["profitFactor"] or 0) > 1
        for p in SEGMENTS
    )
    return {
        "status": "EXPLORATORY_BACKTEST_ONLY",
        "tradeReady": False,
        "qcGate": "REQUIRES_NEW_FORWARD_EVIDENCE" if good_both else "NOT_READY_FOR_LIVE",
        "strategy": "FROZEN_V2_A_H1_REGIME_M15_PULLBACK_RSI14_ATR14",
        "source": {"broker": "HFM", "symbol": "XAUUSDc",
                   "audit": "PASS", "requestedFrom": payload["from"]},
        "bounds": scanner["bounds"],
        "model": {
            "riskAtrMultiplier": RISK_ATR, "targetR": TARGET_R, "maxM15Bars": MAX_BARS,
            "entry": "Next contiguous M15 OPEN following confirmed closed M15 + H1 candidate.",
            "exit": "1.75 ATR stop; 2R target; SL first if both touched; gap open exit; 32 bars max.",
            "bias": "M15 recorded OHLC treated as Bid; Ask approximated with bar spreadPoints.",
            "costs": "Observed M15 spread plus adverse slippage per side and extra spread.",
            "limitations": "No actual tick Ask/Bid, commission, swap, latency, partial fills, market impact.",
        },
        "candidateSetupCountsCrossChecked": counts,
        "scenarios": results,
        "holdoutNotReadForPnl": True,
        "notAForwardTest": True,
        "notes": [
            "Historical train and validation are exploratory: previous V1 reports have exposed 2025-2026.",
            "No true unseen holdout remains within this five-year export.",
            "Research-only outcomes do not authorize market execution, entry-ready prices, or automated orders.",
            "Spread and slippage assumptions are not verified broker costs.",
        ],
    }


def main():
    parser = argparse.ArgumentParser(description="HFM V2-A offline research backtest")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        with gzip.open(args.input, "rt", encoding="utf-8") as handle:
            payload = json.load(handle)
        result = analyze(payload)
    except (ValueError, OSError, EOFError, TypeError, KeyError, json.JSONDecodeError) as exc:
        raise SystemExit(f"V2 BACKTEST GAGAL: {exc}")
    print("STATUS:", result["status"], "| QC:", result["qcGate"])
    for name, scenario in result["scenarios"].items():
        print("SCENARIO:", name)
        for seg, row in scenario["byPeriod"].items():
            s = row["statistics"]
            print(f"  {seg}: {s['trades']} trade | WR {s['winRatePct']}% | "
                  f"net {s['netR']}R | PF {s['profitFactor']} | DD {s['maxDrawdownR']}R")
            print(f"     signals eligible {row['entryCandidates']}, busy {row['skippedBusy']}, "
                  f"gap {row['skippedGap']}, risk/cost {row['skippedRiskVsCost']}")
    print("HOLDOUT from 2025-12 to 2026-12 was NOT scored for this strategy.")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")
    print("REPORT:", args.output)
    print("NO LIVE TRADING / NO VALIDATED EDGE")


if __name__ == "__main__":
    main()
