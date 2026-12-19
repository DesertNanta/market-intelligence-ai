import { calculateIndicators, type Candle } from "./market-csv.ts";
import { evaluateTechnicalSnapshot } from "./manual-screener.ts";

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
  relativeVolume20: number | null;
  referenceVolume20: number | null;
  previousHigh20: number | null;
  previousLow20: number | null;
  priceRangePosition: "ABOVE" | "BELOW" | "WITHIN" | "INSUFFICIENT";
  trend: "UP" | "DOWN" | "MIXED" | "INSUFFICIENT";
  momentum: "HIGH" | "LOW" | "MID" | "INSUFFICIENT";
  observations: string[];
  summary: string[];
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
  // Relative volume compares today's session only to the PREVIOUS 20 sessions.
  // Null/zero history never becomes a fabricated relative-volume value.
  const previous20 = candles.slice(-21, -1);
  const referenceVolume = previous20.length === 20 && previous20.every((row) => row.volume !== null)
    ? mean(previous20.map((row) => row.volume!), 20)
    : null;
  const relativeVolume20 = latest.volume !== null && referenceVolume !== null && referenceVolume > 0
    ? latest.volume / referenceVolume : null;
  // Reference range intentionally excludes the current session, avoiding look-ahead.
  const previousHigh20 = previous20.length === 20 ? Math.max(...previous20.map((row) => row.high)) : null;
  const previousLow20 = previous20.length === 20 ? Math.min(...previous20.map((row) => row.low)) : null;
  const priceRangePosition = previousHigh20 === null || previousLow20 === null
    ? "INSUFFICIENT" as const
    : latest.close > previousHigh20 ? "ABOVE" as const
      : latest.close < previousLow20 ? "BELOW" as const
        : "WITHIN" as const;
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
  const summary: string[] = [];
  if (snapshot.trend === "UP") {
    summary.push("Struktur historis menguat: close > EMA20 > EMA50.");
  } else if (snapshot.trend === "DOWN") {
    summary.push("Struktur historis melemah: close < EMA20 < EMA50.");
  } else if (snapshot.trend === "MIXED") {
    summary.push("Susunan close, EMA20, dan EMA50 belum membentuk tren yang konsisten.");
  } else {
    summary.push("Riwayat data belum cukup untuk menilai struktur EMA50.");
  }
  if (indicators.rsi14 === null) {
    summary.push("RSI14 belum tersedia karena jumlah candle kurang.");
  } else if (indicators.rsi14 >= 70) {
    summary.push("RSI14 di area tinggi (≥70), menggambarkan momentum historis kuat; bukan kepastian koreksi.");
  } else if (indicators.rsi14 <= 30) {
    summary.push("RSI14 di area rendah (≤30), menggambarkan momentum historis lemah; bukan kepastian rebound.");
  } else {
    summary.push("RSI14 berada pada rentang 30–70.");
  }
  if (last20.length >= 20) {
    summary.push("Rentang harga 20 sesi: low terendah " +
      Math.min(...last20.map((row) => row.low)) +
      " IDR, high tertinggi " + Math.max(...last20.map((row) => row.high)) + " IDR.");
  }
  if (priceRangePosition === "ABOVE") {
    summary.push("Penutupan terakhir melampaui high 20 sesi sebelumnya; pengamatan historis, bukan konfirmasi breakout yang akan berlanjut.");
  } else if (priceRangePosition === "BELOW") {
    summary.push("Penutupan terakhir berada di bawah low 20 sesi sebelumnya; pengamatan historis, bukan prediksi penurunan berikutnya.");
  } else if (priceRangePosition === "WITHIN") {
    summary.push("Penutupan terakhir masih di dalam rentang high-low 20 sesi sebelumnya.");
  } else {
    summary.push("Posisi terhadap rentang 20 sesi sebelumnya belum tersedia karena riwayat kurang dari 21 candle.");
  }
  if (relativeVolume20 !== null) {
    summary.push("Volume sesi terakhir " + relativeVolume20.toFixed(2) +
      "× rata-rata 20 sesi sebelumnya; ukuran aktivitas historis, bukan indikasi akumulasi/distribusi yang terverifikasi.");
  } else {
    summary.push("Volume relatif 20 sesi tidak tersedia karena riwayat volume kurang, kosong, atau rata-rata pembanding nol.");
  }
  if (stale) {
    summary.push("Data berumur lebih dari 7 hari kalender; analisis mungkin tidak mencerminkan kondisi terbaru.");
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
    relativeVolume20,
    referenceVolume20: referenceVolume,
    previousHigh20,
    previousLow20,
    priceRangePosition,
    trend: snapshot.trend,
    momentum: snapshot.momentum,
    observations: snapshot.observations,
    summary,
    dataNotes,
  };
}
