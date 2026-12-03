import { calculateIndicators, type Candle } from "./market-csv";
import { evaluateTechnicalSnapshot } from "./manual-screener";

export type AutomaticStockAnalysis = {
  symbol: string;
  displayName: string;
  source: "EODHD";
  exchange: "IDX";
  providerSymbol: string;
  currency: "IDR";
  timeframe: "1day";
  pricing: "UNADJUSTED_OHLC";
  isRealtime: false;
  retrievedAt: string;
  lastTradingDate: string;
  lastTradeDateAgeDays: number;
  staleByCalendarDays: boolean;
  candlesUsed: number;
  close: number;
  previousClose: number;
  changePercent: number;
  sma20: number | null;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi14: number | null;
  atr14: number | null;
  atrPercent: number | null;
  support20: number | null;
  resistance20: number | null;
  averageVolume20: number | null;
  latestVolume: number | null;
  trend: "UP" | "DOWN" | "MIXED" | "INSUFFICIENT";
  momentum: "HIGH" | "LOW" | "MID" | "INSUFFICIENT";
  observations: string[];
  dataNotes: string[];
};

function mean(values: number[], period: number): number | null {
  if (values.length < period) return null;
  return values.slice(-period).reduce((sum, value) => sum + value, 0) / period;
}

function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  let value = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const factor = 2 / (period + 1);
  for (let index = period; index < values.length; index += 1) {
    value = values[index] * factor + value * (1 - factor);
  }
  return value;
}

export function analyzeIdxEod(
  ticker: string,
  displayName: string,
  candles: Candle[],
  now: Date = new Date(),
): AutomaticStockAnalysis {
  if (candles.length < 2) {
    throw new Error("Minimal dua candle diperlukan untuk analisis.");
  }
  const latest = candles[candles.length - 1];
  const previous = candles[candles.length - 2];
  const lastTradingDate = latest.time.slice(0, 10);
  const calendarAgeDays = Math.floor(
    (Date.parse(now.toISOString().slice(0, 10) + "T00:00:00Z") - latest.epoch)
    / 86_400_000,
  );
  if (calendarAgeDays < 0) {
    throw new Error("Candle EOD tidak boleh berada di masa depan.");
  }
  const indicators = calculateIndicators(candles);
  const snapshot = evaluateTechnicalSnapshot(candles, indicators);
  const closes = candles.map((item) => item.close);
  const last20 = candles.slice(-20);
  const vol20 = last20.length >= 20 && last20.every((row) => row.volume !== null)
    ? mean(last20.map((row) => row.volume!), 20)
    : null;
  const stale = calendarAgeDays > 7;
  const dataNotes = [
    "Harga OHLC harian tanpa penyesuaian split/dividen; dapat berubah pada aksi korporasi.",
    "Sumber EODHD dapat terlambat, mengalami koreksi, atau memiliki batas cakupan paket.",
    "Status teknikal adalah deskripsi historis, bukan probabilitas atau sinyal transaksi.",
  ];
  if (stale) {
    dataNotes.unshift("PERINGATAN: Candle terbaru lebih dari 7 hari kalender yang lalu; verifikasi suspensi, libur, dan ketersediaan sumber.");
  }
  if (candles.length < 200) {
    dataNotes.push("EMA200 belum tersedia jika data historis kurang dari 200 candle.");
  }
  return {
    symbol: ticker,
    displayName,
    source: "EODHD",
    exchange: "IDX",
    providerSymbol: ticker + ".JK",
    currency: "IDR",
    timeframe: "1day",
    pricing: "UNADJUSTED_OHLC",
    isRealtime: false,
    retrievedAt: now.toISOString(),
    lastTradingDate,
    lastTradeDateAgeDays: calendarAgeDays,
    staleByCalendarDays: stale,
    candlesUsed: candles.length,
    close: latest.close,
    previousClose: previous.close,
    changePercent: (latest.close / previous.close - 1) * 100,
    sma20: mean(closes, 20),
    ema20: indicators.ema20,
    ema50: indicators.ema50,
    ema200: ema(closes, 200),
    rsi14: indicators.rsi14,
    atr14: indicators.atr14,
    atrPercent: snapshot.atrPercent,
    support20: last20.length >= 20 ? Math.min(...last20.map((row) => row.low)) : null,
    resistance20: last20.length >= 20 ? Math.max(...last20.map((row) => row.high)) : null,
    averageVolume20: vol20,
    latestVolume: latest.volume,
    trend: snapshot.trend,
    momentum: snapshot.momentum,
    observations: snapshot.observations,
    dataNotes,
  };
}
