/**
 * Independent recalculation of the response's displayed EOD aggregates.
 * Uses only candles already returned to the authenticated browser; no network,
 * Supabase writes, API tokens, or additional provider quota.
 *
 * This verifies internal consistency, NOT the vendor's market-price accuracy.
 */
import type { AutomaticStockAnalysis } from "./automatic-stock-analysis.ts";
import type { ChartBar } from "./eod-chart-quality.ts";

export type AuditCheck = {
  id: "provenance" | "candles" | "latest" | "previous_close" | "volume20"
    | "reference_volume20" | "rvol20" | "prior_range";
  status: "PASS" | "REVIEW" | "SKIP";
  description: string;
};
export type SnapshotAudit = {
  status: "PASS" | "REVIEW" | "PARTIAL";
  checks: AuditCheck[];
  scope: "INTERNAL_RESPONSE_CONSISTENCY_ONLY";
};

function equalsNumber(actual: number | null, expected: number | null): boolean {
  if (actual === null || expected === null) return actual === expected;
  return Number.isFinite(actual) && Number.isFinite(expected)
    && Math.abs(actual - expected) <= Math.max(1e-8, Math.abs(expected) * 1e-9);
}

function meanVolume(bars: ChartBar[]): number | null {
  if (bars.some((bar) => bar.volume === null)) return null;
  return bars.reduce((sum, bar) => sum + (bar.volume ?? 0), 0) / bars.length;
}

/** Only audits visible EOD bars; every error is marked REVIEW, never corrected. */
export function auditStockResponse(report: AutomaticStockAnalysis, bars: ChartBar[]): SnapshotAudit {
  const checks: AuditCheck[] = [];
  const add = (id: AuditCheck["id"], passed: boolean | null, description: string) =>
    checks.push({ id, status: passed === null ? "SKIP" : passed ? "PASS" : "REVIEW", description });

  add("provenance",
    report.source === "EODHD" && report.exchange === "IDX" && report.currency === "IDR"
      && report.timeframe === "1day" && report.pricing === "UNADJUSTED_OHLC"
      && report.isRealtime === false && report.providerSymbol === report.symbol + ".JK",
    "Metadata sumber, bursa, mata uang, jenis harga, dan status EOD konsisten.");

  const validBars = bars.length >= 2 && bars.every((bar, index) =>
    /^\d{4}-\d{2}-\d{2}$/.test(bar.date)
    && (index === 0 || bars[index - 1].date < bar.date)
    && [bar.open, bar.high, bar.low, bar.close].every(v => Number.isFinite(v) && v > 0)
    && bar.high >= Math.max(bar.open, bar.low, bar.close)
    && bar.low <= Math.min(bar.open, bar.high, bar.close)
    && (bar.volume === null || (Number.isSafeInteger(bar.volume) && bar.volume >= 0))
  );
  add("candles", validBars && report.candlesUsed >= bars.length,
    "Candle yang ditampilkan berurutan, valid, dan tidak melebihi jumlah riwayat analisis.");
  if (!validBars) {
    return { status: "REVIEW", checks, scope: "INTERNAL_RESPONSE_CONSISTENCY_ONLY" };
  }

  const latest = bars[bars.length - 1];
  const prior = bars[bars.length - 2];
  add("latest", report.lastTradingDate === latest.date
    && equalsNumber(report.close, latest.close)
    && equalsNumber(report.latestVolume, latest.volume),
  "Penutupan, volume, dan tanggal bursa cocok dengan candle terakhir.");
  add("previous_close", equalsNumber(report.previousClose, prior.close)
    && equalsNumber(report.changePercent, (latest.close / prior.close - 1) * 100),
  "Perubahan harian cocok dengan penutupan candle sebelumnya.");

  const last20 = bars.slice(-20);
  const avg20 = last20.length === 20 ? meanVolume(last20) : null;
  add("volume20", last20.length === 20
    ? equalsNumber(report.averageVolume20, avg20)
    : report.averageVolume20 === null ? null : false,
  "Rata-rata volume 20 candle terakhir cocok; volume hilang tidak diisi nol.");

  if (bars.length < 21) {
    add("reference_volume20", report.referenceVolume20 === null ? null : false,
      "Rerata volume 20 sesi sebelumnya belum tersedia karena riwayat kurang dari 21 candle.");
    add("rvol20", report.relativeVolume20 === null ? null : false,
      "RVOL20 membutuhkan 20 sesi pembanding sebelum candle terakhir.");
    add("prior_range", report.previousHigh20 === null && report.previousLow20 === null
      && report.priceRangePosition === "INSUFFICIENT" ? null : false,
      "Rentang sebelumnya membutuhkan 21 candle; candle terakhir tidak menjadi pembanding.");
  } else {
    const preceding20 = bars.slice(-21, -1);
    const reference = meanVolume(preceding20);
    add("reference_volume20", equalsNumber(report.referenceVolume20, reference),
      "Pembanding RVOL20 cocok dengan rata-rata volume 20 sesi sebelumnya.");
    const expectedRvol = reference !== null && reference > 0 && latest.volume !== null
      ? latest.volume / reference : null;
    add("rvol20", equalsNumber(report.relativeVolume20, expectedRvol),
      "RVOL20 dihitung ulang dari volume 20 sesi sebelum candle terakhir.");
    const high = Math.max(...preceding20.map(bar => bar.high));
    const low = Math.min(...preceding20.map(bar => bar.low));
    const position = latest.close > high ? "ABOVE"
      : latest.close < low ? "BELOW" : "WITHIN";
    add("prior_range", equalsNumber(report.previousHigh20, high)
      && equalsNumber(report.previousLow20, low) && report.priceRangePosition === position,
    "Posisi penutupan dibandingkan dengan high/low 20 sesi sebelumnya, tanpa look-ahead.");
  }
  return {
    status: checks.some(item => item.status === "REVIEW") ? "REVIEW"
      : checks.some(item => item.status === "SKIP") ? "PARTIAL" : "PASS",
    checks,
    scope: "INTERNAL_RESPONSE_CONSISTENCY_ONLY",
  };
}
