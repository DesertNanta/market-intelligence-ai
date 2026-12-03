import { calculateIndicators, type Candle } from "./market-csv.ts";

export type GoldEodReport = {
  symbol: "XAUUSD";
  providerSymbol: "XAUUSD.FOREX";
  source: "EODHD";
  instrument: "OTC_SPOT_GOLD_REFERENCE";
  unit: "USD_PER_TROY_OUNCE";
  timeframe: "1day";
  isRealtime: false;
  volumeAvailable: false;
  lastTradingDate: string;
  retrievedAt: string;
  staleByCalendarDays: boolean;
  candlesUsed: number;
  close: number;
  previousClose: number;
  changePercent: number;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi14: number | null;
  atr14: number | null;
  atrPercent: number | null;
  summary: string[];
  caveats: string[];
};

function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  let result = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (let index = period; index < values.length; index++) {
    result = values[index] * (2 / (period + 1)) + result * (1 - 2 / (period + 1));
  }
  return result;
}

export function analyzeGoldEod(candles: Candle[], now: Date = new Date()): GoldEodReport {
  if (candles.length < 2) throw new Error("Riwayat XAUUSD memerlukan minimal dua candle.");
  const last = candles[candles.length - 1];
  const prior = candles[candles.length - 2];
  if (!Number.isFinite(last.close) || last.close <= 0 || !Number.isFinite(prior.close) || prior.close <= 0) {
    throw new Error("Harga EOD XAUUSD tidak valid.");
  }
  const lastTradingDate = last.time.slice(0, 10);
  const elapsed = Math.floor((Date.parse(now.toISOString().slice(0, 10) + "T00:00:00Z")
    - Date.parse(lastTradingDate + "T00:00:00Z")) / 86_400_000);
  if (elapsed < 0) throw new Error("Tanggal emas EOD tidak boleh berasal dari masa depan.");
  const indicators = calculateIndicators(candles);
  const closes = candles.map(row => row.close);
  const atrPercent = indicators.atr14 === null ? null : indicators.atr14 / last.close * 100;
  const ema200 = ema(closes, 200);
  const summary = [
    indicators.ema20 === null || indicators.ema50 === null
      ? "Riwayat belum cukup untuk membandingkan EMA20 dan EMA50."
      : last.close > indicators.ema20 && indicators.ema20 > indicators.ema50
        ? "Struktur historis EMA positif: close > EMA20 > EMA50."
        : last.close < indicators.ema20 && indicators.ema20 < indicators.ema50
          ? "Struktur historis EMA negatif: close < EMA20 < EMA50."
          : "Susunan harga dan EMA20/EMA50 campuran.",
    indicators.rsi14 === null ? "RSI14 belum tersedia."
      : "RSI14 " + indicators.rsi14.toFixed(2) + " (momentum EOD historis).",
    atrPercent === null ? "ATR14 belum tersedia."
      : "ATR14 relatif " + atrPercent.toFixed(2) + "% dari penutupan EOD.",
  ];
  const stale = elapsed > 7;
  if (stale) summary.unshift("PERINGATAN: Data terakhir lebih dari tujuh hari kalender yang lalu.");
  return {
    symbol: "XAUUSD", providerSymbol: "XAUUSD.FOREX", source: "EODHD",
    instrument: "OTC_SPOT_GOLD_REFERENCE", unit: "USD_PER_TROY_OUNCE",
    timeframe: "1day", isRealtime: false, volumeAvailable: false,
    lastTradingDate, retrievedAt: now.toISOString(), staleByCalendarDays: stale,
    candlesUsed: candles.length, close: last.close, previousClose: prior.close,
    changePercent: (last.close / prior.close - 1) * 100,
    ema20: indicators.ema20, ema50: indicators.ema50, ema200,
    rsi14: indicators.rsi14, atr14: indicators.atr14, atrPercent,
    summary,
    caveats: [
      "XAUUSD.FOREX adalah referensi spot emas OTC vendor, bukan PAXG atau COMEX futures.",
      "Harga dalam USD per troy ounce, bukan Rupiah dan bukan harga buy/sell broker MT5.",
      "EOD harian bukan streaming harga real-time, dan waktu cut-off broker/vendor dapat berbeda.",
      "Spot OTC tidak memiliki volume perdagangan global terkonsolidasi; volume tidak digunakan.",
      "Kalender ekonomi CPI/NFP/FOMC, spread broker, DXY, US10Y dan risk veto belum terintegrasi.",
      "Setup BUY/SELL dengan entry, stop loss dan take profit berasal dari modul EOD kondisional terpisah; bukan order broker, sinyal live, atau konfirmasi makro.",
    ],
  };
}
