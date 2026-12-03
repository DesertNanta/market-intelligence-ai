/**
 * Deterministic, descriptive multi-file technical screener.
 *
 * This is NOT an AI signal engine, market-feed connector, model output,
 * recommendation, forecast, or backtest. Input is the user's own OHLCV.
 */
import type { Candle, Indicators } from "./market-csv";

export type TrendRegime = "UP" | "DOWN" | "MIXED" | "INSUFFICIENT";
export type MomentumRegime = "HIGH" | "LOW" | "MID" | "INSUFFICIENT";

export type TechnicalSnapshot = {
  candleCount: number;
  lastCandleTime: string;
  latestClose: number;
  changePercent: number | null;
  trend: TrendRegime;
  momentum: MomentumRegime;
  rsi14: number | null;
  ema20: number | null;
  ema50: number | null;
  atrPercent: number | null;
  gapCount: number;
  expectedGapMinutes: number | null;
  missingVolumeCount: number;
  observations: string[];
  provenance: "USER_SUPPLIED_UNVERIFIED_CSV";
};

function median(items: number[]): number {
  const ordered = [...items].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 0
    ? (ordered[middle - 1] + ordered[middle]) / 2
    : ordered[middle];
}

export function evaluateTechnicalSnapshot(
  candles: Candle[],
  indicators: Indicators,
): TechnicalSnapshot {
  if (candles.length < 2) {
    throw new Error("Analisis memerlukan paling sedikit dua candle valid.");
  }
  const last = candles[candles.length - 1];
  if (!(last.close > 0)) {
    throw new Error("Close terakhir harus positif.");
  }

  let trend: TrendRegime = "INSUFFICIENT";
  if (indicators.ema20 !== null && indicators.ema50 !== null) {
    if (last.close > indicators.ema20 && indicators.ema20 > indicators.ema50) {
      trend = "UP";
    } else if (last.close < indicators.ema20 && indicators.ema20 < indicators.ema50) {
      trend = "DOWN";
    } else {
      trend = "MIXED";
    }
  }

  const rsi = indicators.rsi14;
  const momentum: MomentumRegime =
    rsi === null ? "INSUFFICIENT"
      : rsi >= 70 ? "HIGH"
        : rsi <= 30 ? "LOW"
          : "MID";

  const gaps = candles.slice(1).map((row, index) => row.epoch - candles[index].epoch);
  if (gaps.some((gap) => !Number.isFinite(gap) || gap <= 0)) {
    throw new Error("Candle harus memiliki waktu yang unik dan terurut.");
  }
  const typicalGap = gaps.length > 0 ? median(gaps) : null;
  const gapCount = typicalGap === null ? 0 : gaps.filter((gap) => gap > typicalGap * 3).length;
  const missingVolumeCount = candles.filter((row) => row.volume === null).length;
  const observations: string[] = [];
  if (candles.length < 50) {
    observations.push("Kurang dari 50 candle; EMA50 dan klasifikasi tren belum dapat dihitung.");
  }
  if (gapCount) {
    observations.push(`${gapCount} jeda waktu >3× interval median; mungkin akhir pekan, libur bursa, atau data yang hilang.`);
  }
  if (missingVolumeCount > 0) {
    observations.push(`Volume tidak tersedia pada ${missingVolumeCount} candle.`);
  }
  if (observations.length === 0) {
    observations.push("Tidak ditemukan masalah format tambahan. Keaslian sumber belum diverifikasi.");
  }
  return {
    candleCount: candles.length,
    lastCandleTime: last.time,
    latestClose: last.close,
    changePercent: indicators.lastChangePct,
    trend,
    momentum,
    rsi14: rsi,
    ema20: indicators.ema20,
    ema50: indicators.ema50,
    atrPercent: indicators.atr14 === null ? null : indicators.atr14 / last.close * 100,
    gapCount,
    expectedGapMinutes: typicalGap === null ? null : typicalGap / 60_000,
    missingVolumeCount,
    observations,
    provenance: "USER_SUPPLIED_UNVERIFIED_CSV",
  };
}
