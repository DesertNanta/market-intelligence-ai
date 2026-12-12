"""Hypothetical gross R statistics from *validated* forward paper CLOSE events.

No look-ahead, no brokerage PnL, no fabricated trades. Never score OPEN or
SKIP events as wins/losses. Profit factor is null when loss denominator is
zero; win rate and average R are null before the first completed trade.
"""
from __future__ import annotations

import math
from typing import Any


def calculate_paper_analytics(closed_trades: list[dict[str, Any]]) -> dict:
    wins = losses = flats = 0
    positives = negatives = equity = peak = max_drawdown = 0.0
    points = []
    for item in closed_trades:
        r = item["grossRBeforeFeesSwaps"]
        if not isinstance(r, (int, float)) or not math.isfinite(r):
            raise ValueError("Hasil R paper bukan finite.")
        if r > 0:
            wins += 1
            positives += r
        elif r < 0:
            losses += 1
            negatives -= r
        else:
            flats += 1
        equity += r
        peak = max(peak, equity)
        max_drawdown = max(max_drawdown, peak - equity)
        points.append({
            "closedAtUTC": item["closedAtUTC"],
            "side": item["side"],
            "reason": item["reason"],
            "grossRBeforeFeesSwaps": round(r, 6),
            "cumulativeGrossR": round(equity, 6),
        })
    completed = len(closed_trades)
    return {
        "closedPositions": completed,
        "wins": wins, "losses": losses, "flat": flats,
        "winRatePct": round(wins / completed * 100, 2) if completed else None,
        "averageGrossR": round(equity / completed, 6) if completed else None,
        "totalGrossR": round(equity, 6),
        "grossProfitFactor": round(positives / negatives, 6) if negatives else None,
        "maxDrawdownGrossR": round(max_drawdown, 6),
        "sampleSufficientForReview": completed >= 30,
        "recentClosed": points[-50:],
        "disclaimer": "Hypothetical sampled-quote gross R before commissions/swaps; "
                      "not executable fills or verified trading returns.",
    }
