import type { Candle } from "./market-csv.ts";

/** Research-only close-confirmed fractals and breaks on unadjusted EOD bars. */
export type Swing = {
  side: "HIGH" | "LOW";
  price: number;
  pivotDate: string;
  confirmedOn: string;
  pivotIndex: number;
};
export type StructureEvent = {
  kind: "BOS" | "CHOCH";
  direction: "BULLISH" | "BEARISH";
  date: string;
  level: number;
  pivotDate: string;
};
export type LiquiditySweep = {
  side: "ABOVE_HIGH" | "BELOW_LOW";
  date: string;
  level: number;
  wickExtreme: number;
};
export type FvgObservation = {
  side: "BULLISH" | "BEARISH";
  date: string;
  lower: number;
  upper: number;
  atrAtDetection: number;
  threshold: number;
  // A gap's existence does not prove that an unfilled tradeable zone remains.
  status: "HISTORICAL_UNVALIDATED";
};
export type SmcResearch = {
  source: "DETERMINISTIC_EOD_UNADJUSTED";
  strength: 2 | 3;
  candleCount: number;
  latestCloseDate: string | null;
  direction: "BULLISH" | "BEARISH" | "UNDETERMINED";
  swings: Swing[];
  events: StructureEvent[];
  sweeps: LiquiditySweep[];
  fairValueGaps: FvgObservation[];
};

function strictPivot(bars: Candle[], index: number, strength: number, key: "high" | "low"): boolean {
  const v = bars[index][key];
  for (let delta = 1; delta <= strength; delta++) {
    if (key === "high") {
      if (v <= bars[index - delta].high || v <= bars[index + delta].high) return false;
    } else {
      if (v >= bars[index - delta].low || v >= bars[index + delta].low) return false;
    }
  }
  return true;
}

function recentAtr(bars: Candle[], i: number): number | null {
  // 14 complete true ranges require at least 15 bars.
  if (i < 14) return null;
  let total = 0;
  for (let k = i - 13; k <= i; k++) {
    const row = bars[k];
    const prevClose = bars[k - 1].close;
    total += Math.max(row.high - row.low, Math.abs(row.high - prevClose), Math.abs(row.low - prevClose));
  }
  return total / 14;
}

/**
 * Confirm swing N bars after the pivot. A close cross after confirmation is
 * required for BOS/CHoCH; wick-only penetration never becomes BOS.
 * All events are built in chronological order with no future-bar access.
 */
export function analyzeSmcStructure(bars: Candle[], strength: 2 | 3 = 2): SmcResearch {
  if (strength !== 2 && strength !== 3) throw new Error("Fractal strength harus 2 atau 3.");
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!Number.isFinite(b.epoch) || ![b.open, b.high, b.low, b.close].every(v => Number.isFinite(v) && v > 0)
      || b.high < Math.max(b.open, b.close, b.low) || b.low > Math.min(b.open, b.close, b.high)
      || (i > 0 && b.epoch <= bars[i - 1].epoch)) {
      throw new Error("Candle SMC harus valid, unik, dan terurut.");
    }
  }
  const swings: Swing[] = [];
  const events: StructureEvent[] = [];
  const sweeps: LiquiditySweep[] = [];
  const fairValueGaps: FvgObservation[] = [];
  let currentHigh: Swing | null = null;
  let currentLow: Swing | null = null;
  let direction: SmcResearch["direction"] = "UNDETERMINED";
  const consumed = new Set<string>();
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    const date = bar.time.slice(0, 10);
    const pivot = i - strength;
    if (pivot >= strength) {
      for (const key of ["high", "low"] as const) {
        if (!strictPivot(bars, pivot, strength, key)) continue;
        const swing: Swing = {
          side: key === "high" ? "HIGH" : "LOW",
          price: bars[pivot][key],
          pivotDate: bars[pivot].time.slice(0, 10),
          confirmedOn: date,
          pivotIndex: pivot,
        };
        swings.push(swing);
        if (key === "high") currentHigh = swing;
        else currentLow = swing;
      }
    }

    if (i > 0) {
      const prior = bars[i - 1];
      // i > pivot + strength: no event on the same bar that confirms a pivot.
      if (currentHigh && i > currentHigh.pivotIndex + strength) {
        const id = "H" + currentHigh.pivotIndex;
        if (!consumed.has(id) && prior.close <= currentHigh.price && bar.close > currentHigh.price) {
          events.push({
            kind: direction === "BEARISH" ? "CHOCH" : "BOS",
            direction: "BULLISH", date, level: currentHigh.price, pivotDate: currentHigh.pivotDate,
          });
          direction = "BULLISH"; consumed.add(id);
        } else if (prior.close <= currentHigh.price && bar.high > currentHigh.price && bar.close <= currentHigh.price) {
          sweeps.push({ side: "ABOVE_HIGH", date, level: currentHigh.price, wickExtreme: bar.high });
        }
      }
      if (currentLow && i > currentLow.pivotIndex + strength) {
        const id = "L" + currentLow.pivotIndex;
        if (!consumed.has(id) && prior.close >= currentLow.price && bar.close < currentLow.price) {
          events.push({
            kind: direction === "BULLISH" ? "CHOCH" : "BOS",
            direction: "BEARISH", date, level: currentLow.price, pivotDate: currentLow.pivotDate,
          });
          direction = "BEARISH"; consumed.add(id);
        } else if (prior.close >= currentLow.price && bar.low < currentLow.price && bar.close >= currentLow.price) {
          sweeps.push({ side: "BELOW_LOW", date, level: currentLow.price, wickExtreme: bar.low });
        }
      }
    }
    // Basic 3-bar FVG heuristic with 0.5 × ATR(14) at detection.
    if (i >= 14 && i >= 2) {
      const atr = recentAtr(bars, i);
      if (atr !== null && atr > 0) {
        const twoAgo = bars[i - 2];
        const upperGap = bar.low - twoAgo.high;
        const lowerGap = twoAgo.low - bar.high;
        if (upperGap >= atr * 0.5 && upperGap > 0) {
          fairValueGaps.push({ side: "BULLISH", date, lower: twoAgo.high, upper: bar.low,
            atrAtDetection: atr, threshold: atr * 0.5, status: "HISTORICAL_UNVALIDATED" });
        } else if (lowerGap >= atr * 0.5 && lowerGap > 0) {
          fairValueGaps.push({ side: "BEARISH", date, lower: bar.high, upper: twoAgo.low,
            atrAtDetection: atr, threshold: atr * 0.5, status: "HISTORICAL_UNVALIDATED" });
        }
      }
    }
  }
  return {
    source: "DETERMINISTIC_EOD_UNADJUSTED", strength, candleCount: bars.length,
    latestCloseDate: bars.at(-1)?.time.slice(0, 10) ?? null,
    direction, swings: swings.slice(-12), events: events.slice(-12), sweeps: sweeps.slice(-8),
    fairValueGaps: fairValueGaps.slice(-8),
  };
}
