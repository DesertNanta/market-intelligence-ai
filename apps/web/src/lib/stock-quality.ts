import type { AutomaticStockAnalysis } from "./automatic-stock-analysis";
import type { CandleQualityReport } from "./eod-chart-quality";
import type { StockFundamentals } from "./stock-fundamentals";

export type StockQualityCheck = { name: string; passed: boolean; detail: string };
export type StockQualityReport = {
  decision: "WATCH_BUY" | "NO_BUY" | "INSUFFICIENT_DATA";
  score: number;
  checks: StockQualityCheck[];
  estimatedTurnoverIdr: number | null;
  estimatedAverageTurnover20Idr: number | null;
  volumeRatio: number | null;
  fundamentals: StockFundamentals | null;
  fundamentalStatus: "AVAILABLE" | "UNAVAILABLE";
  note: string;
};

/**
 * EODHD daily volume is a shares-traded figure, not order book / broker flow.
 * Close × volume is only a rough proxy for daily trading turnover (IDR).
 */
export function evaluateStockQuality(
  technical: AutomaticStockAnalysis,
  fundamentals: StockFundamentals | null,
  candleQuality: Pick<CandleQualityReport, "status">,
  now: Date = new Date(),
): StockQualityReport {
  const close = technical.close;
  const volume = technical.latestVolume;
  const average = technical.averageVolume20;
  const volumeRatio = volume !== null && average !== null && average > 0 ? volume / average : null;
  const estimatedTurnoverIdr = volume !== null ? close * volume : null;
  const estimatedAverageTurnover20Idr = average !== null ? close * average : null;
  const quarterAge = fundamentals?.recentQuarter
    ? Math.floor((now.getTime() - Date.parse(fundamentals.recentQuarter + "T00:00:00Z")) / 86400000)
    : null;
  const checks: StockQualityCheck[] = [];
  const check = (name: string, passed: boolean, detail: string) =>
    checks.push({ name, passed, detail });

  check("Harga > Rp50", close > 50, `Penutupan EOD Rp${close.toLocaleString("id-ID")} (tidak termasuk Rp50).`);
  check("Data bursa masih wajar", !technical.staleByCalendarDays && technical.lastTradeDateAgeDays <= 7,
    `Usia candle terakhir: ${technical.lastTradeDateAgeDays} hari kalender.`);
  check("Riwayat dan kualitas OHLC", technical.candlesUsed >= 100 && candleQuality.status === "NO_FLAGS",
    `${technical.candlesUsed} candle; status anomali ${candleQuality.status}.`);
  check("Tren chart", technical.trend === "UP" && technical.ema200 !== null && close > technical.ema200,
    "Close > EMA20 > EMA50 dan di atas EMA200.");
  check("Momentum chart", technical.rsi14 !== null && technical.rsi14 >= 45 && technical.rsi14 <= 70,
    `RSI14: ${technical.rsi14?.toFixed(2) ?? "tidak tersedia"} (syarat 45–70).`);
  check("Aktivitas volume", volumeRatio !== null && volumeRatio >= 0.8,
    `Volume terakhir / rerata 20 hari: ${volumeRatio?.toFixed(2) ?? "tidak tersedia"}× (min 0,8×).`);
  check("Likuiditas transaksi (estimasi)", estimatedTurnoverIdr !== null && estimatedAverageTurnover20Idr !== null
    && estimatedTurnoverIdr >= 10_000_000_000 && estimatedAverageTurnover20Idr >= 10_000_000_000,
    "Close × volume dan rerata proksi nilai transaksi ≥Rp10 miliar; bukan data value/frequency transaksi resmi.");
  check("Perusahaan masih tercatat", !!fundamentals && !fundamentals.isDelisted,
    fundamentals ? "Status delisting: " + String(fundamentals.isDelisted) : "Fundamental belum tersedia.");
  check("Laporan fundamental cukup mutakhir", quarterAge !== null && quarterAge >= 0 && quarterAge <= 540,
    `Kuartal laporan terakhir: ${fundamentals?.recentQuarter ?? "tidak tersedia"}.`);
  check("Laba per saham positif", fundamentals?.earningsPerShare !== null && fundamentals?.earningsPerShare !== undefined
    && fundamentals.earningsPerShare > 0, `EPS: ${fundamentals?.earningsPerShare ?? "tidak tersedia"}.`);
  check("ROE sehat", fundamentals?.roePercent !== null && fundamentals?.roePercent !== undefined
    && fundamentals.roePercent >= 8, `ROE TTM: ${fundamentals?.roePercent?.toFixed(2) ?? "tidak tersedia"}% (min 8%).`);
  check("Margin laba positif", fundamentals?.profitMarginPercent !== null && fundamentals?.profitMarginPercent !== undefined
    && fundamentals.profitMarginPercent >= 5, `Profit margin: ${fundamentals?.profitMarginPercent?.toFixed(2) ?? "tidak tersedia"}% (min 5%).`);
  check("Valuasi P/E wajar", fundamentals?.peRatio !== null && fundamentals?.peRatio !== undefined
    && fundamentals.peRatio > 0 && fundamentals.peRatio <= 35,
    `P/E: ${fundamentals?.peRatio?.toFixed(2) ?? "tidak tersedia"} (syarat 0 < P/E ≤35).`);

  const missing = !fundamentals || technical.candlesUsed < 100
    || volume === null || average === null || technical.ema200 === null;
  const passing = checks.every((item) => item.passed);
  return {
    decision: missing ? "INSUFFICIENT_DATA" : passing ? "WATCH_BUY" : "NO_BUY",
    score: Math.round(checks.filter((item) => item.passed).length / checks.length * 100),
    checks, estimatedTurnoverIdr, estimatedAverageTurnover20Idr, volumeRatio,
    fundamentals, fundamentalStatus: fundamentals ? "AVAILABLE" : "UNAVAILABLE",
    note: "Screening EOD bukan order langsung. Tidak tersedia frekuensi transaksi, broker flow, bid/ask, atau orderbook. Konfirmasi ke BEI/broker sebelum transaksi.",
  };
}
