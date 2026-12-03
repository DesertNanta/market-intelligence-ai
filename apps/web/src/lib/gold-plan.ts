/**
 * Intraday technical study for XAUUSD. Every limit price is derived from the
 * timestamped quote, never from a historical anchor or a static example.
 * A WAIT decision is mandatory whenever quote/candles are stale or conflicting.
 */
import { calculateIndicators, type Candle } from "./market-csv.ts";
import type { GoldQuote } from "./gold-feed";

export type GoldPlan = {
  decision: "BUY_LIMIT" | "SELL_LIMIT" | "WAIT";
  executable: false;
  reason: string[];
  quoteAgeSeconds: number;
  candleAgeMinutes: number | null;
  timeframe: "5m";
  rsi14: number | null;
  ema20: number | null;
  ema50: number | null;
  atr14: number | null;
  support24: number | null;
  resistance24: number | null;
  entries: number[];
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  validityMinutes: 5;
};

function roundPrice(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildGoldPlan(quote: GoldQuote, candles: Candle[], now: Date = new Date()): GoldPlan {
  const last = candles.at(-1);
  const candleAgeMinutes = last ? (now.getTime() - last.epoch) / 60000 : null;
  const indicators = candles.length >= 2 ? calculateIndicators(candles) : null;
  const last24 = candles.slice(-24);
  const plan: GoldPlan = {
    decision: "WAIT", executable: false, reason: [], timeframe: "5m",
    quoteAgeSeconds: Math.floor((now.getTime() - Date.parse(quote.sourceTime)) / 1000),
    candleAgeMinutes,
    ema20: indicators?.ema20 ?? null, ema50: indicators?.ema50 ?? null,
    rsi14: indicators?.rsi14 ?? null, atr14: indicators?.atr14 ?? null,
    support24: last24.length === 24 ? Math.min(...last24.map((c) => c.low)) : null,
    resistance24: last24.length === 24 ? Math.max(...last24.map((c) => c.high)) : null,
    entries: [], stopLoss: null, takeProfit1: null, takeProfit2: null,
    validityMinutes: 5,
  };
  if (!Number.isFinite(quote.price) || quote.price <= 0) {
    plan.reason.push("Harga referensi tidak valid."); return plan;
  }
  if (plan.quoteAgeSeconds < -90 || plan.quoteAgeSeconds > 150) {
    plan.reason.push("Quote lebih lama dari 150 detik / timestamp tidak konsisten. Harga lama tidak boleh menjadi titik entry.");
    return plan;
  }
  if (candles.length < 60 || !last || candleAgeMinutes === null) {
    plan.reason.push("Sedikitnya 60 candle M5 diperlukan agar EMA50 dan ATR dapat dihitung.");
    return plan;
  }
  // Candle timestamps denote the opening of the 5-minute bar, not its close.
  if (candleAgeMinutes < -2 || candleAgeMinutes > 15) {
    plan.reason.push("Candle M5 belum mutakhir (lebih dari 15 menit). Entry ditahan.");
    return plan;
  }
  const { ema20, ema50, rsi14, atr14 } = plan;
  if (ema20 === null || ema50 === null || rsi14 === null || atr14 === null || atr14 <= 0) {
    plan.reason.push("EMA, RSI atau ATR belum tersedia."); return plan;
  }
  const divergence = Math.abs(quote.price - last.close);
  if (divergence > Math.max(quote.price * 0.003, atr14 * 3)) {
    plan.reason.push("Harga quote dan candle teknikal berbeda terlalu jauh. Hindari level usang.");
    return plan;
  }
  if (atr14 / quote.price > 0.012) {
    plan.reason.push("Volatilitas ATR M5 sangat tinggi; transaksi ditahan."); return plan;
  }
  const bullish = quote.price > ema20 && ema20 > ema50 && rsi14 >= 48 && rsi14 <= 69;
  const bearish = quote.price < ema20 && ema20 < ema50 && rsi14 >= 31 && rsi14 <= 52;
  if (!bullish && !bearish) {
    plan.reason.push("Tren EMA20/EMA50, harga saat ini dan RSI14 belum memberi konfirmasi satu arah.");
    return plan;
  }

  const direction = bullish ? 1 : -1;
  const offset1 = Math.min(quote.price * 0.005, Math.max(quote.price * 0.0015, atr14 * 0.35));
  const offset2 = Math.min(quote.price * 0.008, Math.max(quote.price * 0.003, atr14 * 0.75));
  const entry1 = roundPrice(quote.price - direction * offset1);
  const entry2 = roundPrice(quote.price - direction * offset2);
  const risk = Math.max(atr14 * 1.2, quote.price * 0.0025);
  // A limit order must be strictly below price for BUY, or above price for SELL.
  if (bullish && !(entry2 < entry1 && entry1 < quote.price)) return plan;
  if (bearish && !(entry2 > entry1 && entry1 > quote.price)) return plan;

  plan.decision = bullish ? "BUY_LIMIT" : "SELL_LIMIT";
  plan.entries = [entry1, entry2];
  plan.stopLoss = roundPrice(entry1 - direction * risk);
  plan.takeProfit1 = roundPrice(entry1 + direction * risk * 1.5);
  plan.takeProfit2 = roundPrice(entry1 + direction * risk * 2.3);
  plan.reason.push(
    bullish ? "Bias naik: quote > EMA20 > EMA50, RSI14 mengonfirmasi momentum."
      : "Bias turun: quote < EMA20 < EMA50, RSI14 mengonfirmasi tekanan jual.",
    "Dua harga LIMIT adalah skenario pullback berbasis ATR M5 dan harga quote terbaru; bukan harga pasar maupun jaminan tersentuh.",
    "Validasi ulang bid/ask, spread, slippage dan berita berdampak tinggi di broker sebelum memasang order.",
  );
  return plan;
}
