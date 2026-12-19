"""V2-A research signal FREQUENCY SCANNER, not a profit backtest.

Reads user's local five-year HFM XAUUSDc gzip export, checks prior audit,
and scans only training + historical validation (the viewed 2025-2026 holdout
is explicitly excluded). All candidate setups are CLOSED M15/H1.
Does not compute entry fill, SL/TP performance, win rate or live entry price.
Does not access MT5, network, orders, Supabase, secrets or any account.
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

from audit_5y_history import inspect, timestamp

M15 = 900
H1 = 3600


def years_later(dt: datetime, years: int) -> datetime:
    try:
        return dt.replace(year=dt.year + years)
    except ValueError:
        return dt.replace(year=dt.year + years, day=28)


def next_ema(previous: float | None, value: float, period: int) -> float:
    if previous is None:
        return value
    return previous + 2.0 / (period + 1) * (value - previous)


class Wilder14:
    """Averages use initial 14-value seed then Wilder smoothing."""
    def __init__(self):
        self.value = None
        self.seed: list[float] = []

    def update(self, value: float) -> float | None:
        if self.value is None:
            self.seed.append(value)
            if len(self.seed) == 14:
                self.value = sum(self.seed) / 14
        else:
            self.value = (self.value * 13 + value) / 14
        return self.value


class Indicators:
    def __init__(self):
        self.count = 0
        self.close_before: float | None = None
        self.ema20: float | None = None
        self.ema50: float | None = None
        self.ema200: float | None = None
        self.atr14 = Wilder14()
        self.gain14 = Wilder14()
        self.loss14 = Wilder14()
        self.ema50_recent = deque(maxlen=6)

    def update(self, bar: dict) -> dict:
        op, hi, lo, cl = (float(bar[x]) for x in ("open", "high", "low", "close"))
        previous_close = self.close_before
        prev_ema20 = self.ema20
        tr = hi - lo if previous_close is None else max(hi - lo, abs(hi - previous_close), abs(lo - previous_close))
        atr = self.atr14.update(tr)
        if previous_close is not None:
            diff = cl - previous_close
            avg_gain = self.gain14.update(max(0.0, diff))
            avg_loss = self.loss14.update(max(0.0, -diff))
        else:
            avg_gain = avg_loss = None
        if avg_gain is None or avg_loss is None:
            rsi = None
        elif avg_gain == 0 and avg_loss == 0:
            rsi = 50.0
        elif avg_loss == 0:
            rsi = 100.0
        else:
            rsi = 100 - 100 / (1 + avg_gain / avg_loss)
        self.ema20 = next_ema(self.ema20, cl, 20)
        self.ema50 = next_ema(self.ema50, cl, 50)
        self.ema200 = next_ema(self.ema200, cl, 200)
        self.close_before = cl
        self.count += 1
        self.ema50_recent.append(self.ema50)
        return {
            "close": cl, "open": op, "atr": atr, "rsi": rsi,
            "ema20": self.ema20, "ema50": self.ema50, "ema200": self.ema200,
            "prevClose": previous_close, "prevEma20": prev_ema20,
            "ema50Past5": self.ema50_recent[0] if len(self.ema50_recent) == 6 else None,
        }


def scan(payload: dict) -> dict:
    if inspect(payload)["status"] != "PASS":
        raise ValueError("Audit histori harus PASS sebelum penelitian V2.")
    if payload.get("symbol") != "XAUUSDc" or payload.get("broker") != "HFM":
        raise ValueError("Wajib HFM XAUUSDc, bukan simbol generik.")
    spec = payload.get("specification", {})
    point = spec.get("point") if isinstance(spec, dict) else None
    if type(point) not in (int, float) or not math.isfinite(point) or point <= 0:
        raise ValueError("specification.point MT5 tidak valid.")
    start = timestamp(payload["from"])
    cutoff_train = years_later(start, 3)
    cutoff_research = years_later(start, 4)
    if cutoff_research >= timestamp(payload["to"]):
        raise ValueError("Rentang 5 tahun tidak tersedia.")
    periods = {
        "train_3y": {"rawReclaims": 0, "candidates": 0, "BUY": 0, "SELL": 0,
                     "skipRegime": 0, "skipRsi": 0, "skipSpread": 0, "skipGap": 0,
                     "skipHistory": 0, "examples": []},
        "validation_1y": {"rawReclaims": 0, "candidates": 0, "BUY": 0, "SELL": 0,
                          "skipRegime": 0, "skipRsi": 0, "skipSpread": 0, "skipGap": 0,
                          "skipHistory": 0, "examples": []},
    }
    h1 = payload["timeframes"]["H1"]
    h_pos = 0
    h_ind = Indicators()
    latest_h1_features = None
    latest_h1_closed = None
    m_ind = Indicators()
    prev_m15_time = None

    for bar in payload["timeframes"]["M15"]:
        opened = timestamp(bar["time"])
        ended = datetime.fromtimestamp(opened.timestamp() + M15, tz=timezone.utc)
        # IMPORTANT: do not inspect or produce signals for the consumed holdout.
        if ended >= cutoff_research:
            break
        while h_pos < len(h1):
            h_opened = timestamp(h1[h_pos]["time"])
            if h_opened.timestamp() + H1 > ended.timestamp():
                break
            latest_h1_features = h_ind.update(h1[h_pos])
            latest_h1_closed = h_opened.timestamp() + H1
            h_pos += 1
        features = m_ind.update(bar)
        period = "train_3y" if ended < cutoff_train else "validation_1y"
        # A pullback reclaim is a two-consecutive-closed-M15 event.
        if m_ind.count < 60 or features["prevClose"] is None or features["prevEma20"] is None:
            prev_m15_time = opened
            continue
        buy_reclaim = (features["prevClose"] <= features["prevEma20"]
                       and features["close"] > features["ema20"]
                       and features["close"] > features["open"]
                       and features["ema20"] > features["ema50"])
        sell_reclaim = (features["prevClose"] >= features["prevEma20"]
                        and features["close"] < features["ema20"]
                        and features["close"] < features["open"]
                        and features["ema20"] < features["ema50"])
        side = "BUY" if buy_reclaim else ("SELL" if sell_reclaim else None)
        if side is None:
            prev_m15_time = opened
            continue
        row = periods[period]
        row["rawReclaims"] += 1
        gap = prev_m15_time is None or (opened - prev_m15_time).total_seconds() != M15
        prev_m15_time = opened
        if gap:
            row["skipGap"] += 1
            continue
        h = latest_h1_features
        if (h is None or h_ind.count < 210 or latest_h1_closed is None
                or ended.timestamp() - latest_h1_closed > H1
                or h["ema50Past5"] is None or h["atr"] is None or h["atr"] <= 0):
            row["skipHistory"] += 1
            continue
        trend_strength = abs(h["ema50"] - h["ema200"]) / h["atr"]
        if side == "BUY":
            regime_ok = (h["ema50"] > h["ema200"] and h["close"] > h["ema50"]
                         and h["ema50"] > h["ema50Past5"])
            rsi_ok = features["rsi"] is not None and 45 <= features["rsi"] <= 65
        else:
            regime_ok = (h["ema50"] < h["ema200"] and h["close"] < h["ema50"]
                         and h["ema50"] < h["ema50Past5"])
            rsi_ok = features["rsi"] is not None and 35 <= features["rsi"] <= 55
        if not regime_ok or trend_strength < 0.3:
            row["skipRegime"] += 1
            continue
        if not rsi_ok:
            row["skipRsi"] += 1
            continue
        spread = float(bar["spreadPoints"]) * float(point)
        if features["atr"] is None or features["atr"] <= 0 or spread >= 0.2 * features["atr"]:
            row["skipSpread"] += 1
            continue
        row["candidates"] += 1
        row[side] += 1
        # Timestamps only, intentionally no executable entry price / SL / TP.
        if len(row["examples"]) < 8:
            row["examples"].append({"closedAtUTC": ended.isoformat(),
                                    "direction": side, "purpose": "HISTORICAL_RESEARCH_ONLY"})
    return {
        "status": "EXPLORATORY_SIGNAL_FREQUENCY_ONLY",
        "tradeReady": False,
        "symbol": "XAUUSDc", "broker": "HFM",
        "strategy": "V2_A_H1_EMA50_200_TREND_M15_EMA20_PULLBACK_RSI14",
        "dataAudited": True,
        "periods": periods,
        "bounds": {"from": start.isoformat(), "trainingEndExclusive": cutoff_train.isoformat(),
                   "researchEndExclusive": cutoff_research.isoformat(),
                   "inspectedHoldoutExcluded": True},
        "noProfitCalculation": True,
        "note": ("This is a setup-count diagnostic, NOT a backtest of executions. "
                 "No PnL, fill, validated win rate, auto order, or real-time entry is produced. "
                 "Historical data through 2026-12-04 have already been inspected via V1; "
                 "later independent forward market data are required for deployment QC."),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="HFM V2-A closed-bar signal-count research")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        with gzip.open(args.input, "rt", encoding="utf-8") as handle:
            payload = json.load(handle)
        result = scan(payload)
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        raise SystemExit(f"V2 RISSET GAGAL: {exc}")
    print("STATUS:", result["status"], "| TRADE READY:", result["tradeReady"])
    for name, row in result["periods"].items():
        print(f"{name}: {row['rawReclaims']} reclaim | "
              f"{row['candidates']} candidates "
              f"(BUY {row['BUY']}, SELL {row['SELL']}) | "
              f"filtered: regime {row['skipRegime']}, "
              f"RSI {row['skipRsi']}, spread {row['skipSpread']}, "
              f"gap {row['skipGap']}, history {row['skipHistory']}")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False),
                           encoding="utf-8")
    print("REPORT:", args.output)
    print("Tidak ada backtest PnL / harga entry live / order trading.")


if __name__ == "__main__":
    main()
