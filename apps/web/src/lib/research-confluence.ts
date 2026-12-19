import type { AutomaticStockAnalysis } from "./automatic-stock-analysis.ts";
import type { CandleQualityReport } from "./eod-chart-quality.ts";
import type { EodSessionCoverage } from "./eod-session-coverage.ts";
import type { SmcResearch } from "./smc-research.ts";

export type PillarId =
  | "trend" | "momentum" | "volume" | "volatility" | "market_structure"
  | "fundamentals" | "macro_news";
export type ConfluencePillar = {
  id: PillarId;
  label: string;
  status: "OBSERVED" | "NOT_AVAILABLE";
  // Score is an exploratory, bounded description of the available evidence,
  // NEVER a calibrated probability of return, a BUY signal or a prediction.
  exploratoryScore: number | null;
  evidence: string;
};
export type ConfluenceReport = {
  version: "RESEARCH_EXPERIMENTAL_V1";
  asset: "IDX_LONG_ONLY";
  asOf: string;
  action: "WAIT";
  actionReason: string;
  riskVeto: string[];
  dataWarnings: string[];
  observedPillars: number;
  totalPillars: 7;
  observationalScore: number | null;
  scoreCoveragePct: number;
  pillars: ConfluencePillar[];
  forbiddenAsSignal: true;
  missingDomains: string[];
};

const round = (x: number) => Math.round(x * 100) / 100;
const p = (id: PillarId, label: string, score: number | null, evidence: string): ConfluencePillar => ({
  id, label, status: score === null ? "NOT_AVAILABLE" : "OBSERVED",
  exploratoryScore: score, evidence,
});

/**
 * Seven-pillar research inventory, not a production 7-pillar trading model.
 * Unknown fundamentals/macro are never converted to neutral or optimistic
 * values and never reweighted into a full-coverage BUY/SELL signal.
 */
export function evaluateResearchConfluence(
  report: AutomaticStockAnalysis,
  structure: SmcResearch,
  quality: CandleQualityReport,
  coverage: EodSessionCoverage,
): ConfluenceReport {
  if (!Number.isFinite(report.close) || report.close <= 0) {
    throw new Error("Harga penutupan tidak dapat dipakai sebagai data confluence.");
  }
  const rsi = report.rsi14;
  const rvol = report.relativeVolume20;
  const atr = report.atrPercent;
  const pillars: ConfluencePillar[] = [
    p("trend", "EMA20 / EMA50", report.trend === "UP" ? 75 : report.trend === "DOWN" ? 25
      : report.trend === "MIXED" ? 50 : null,
    "Status historis " + report.trend + "; bukan prediksi tren."),
    p("momentum", "RSI14", rsi === null ? null
      : round(Math.max(0, Math.min(100, rsi))),
    rsi === null ? "RSI14 tidak tersedia." : "RSI14 " + round(rsi) + "; nilai indikator, bukan probabilitas naik."),
    p("volume", "RVOL20 (partisipasi)", rvol === null ? null
      : rvol >= 1.5 ? 75 : rvol >= 1 ? 60 : 50,
    rvol === null ? "Volume tidak lengkap atau penyebut nol."
      : "RVOL20 " + round(rvol) + "×; volume tinggi tidak memastikan arah."),
    p("volatility", "ATR14 relatif", atr === null || !Number.isFinite(atr) ? null
      : atr > 6 ? 20 : atr > 4 ? 40 : atr > 2 ? 65 : 75,
    atr === null ? "ATR14 relatif belum tersedia."
      : "ATR/close " + round(atr) + "%; risiko historis, bukan hasil masa depan."),
    p("market_structure", "Fractal BOS / CHoCH", structure.direction === "UNDETERMINED" ? null
      : structure.direction === "BULLISH" ? 75 : 25,
    "Struktur fractal N=" + structure.strength + " terakhir: " + structure.direction +
      "; hanya candle EOD terkonfirmasi."),
    p("fundamentals", "Fundamental terverifikasi", null,
      "Belum ada snapshot laporan keuangan berizin, bertanggal dan dapat diaudit."),
    p("macro_news", "Makro dan berita peristiwa", null,
      "Belum ada kalender ekonomi / berita tervalidasi dengan timestamp dan provenance."),
  ];
  const observed = pillars.filter(x => x.status === "OBSERVED");
  const scores = observed.map(x => x.exploratoryScore as number);
  const riskVeto: string[] = [];
  const dataWarnings: string[] = [];
  if (report.staleByCalendarDays) riskVeto.push("Candle EOD sudah lebih dari 7 hari kalender; kelayakan data harus dinilai ulang.");
  if (quality.status === "REVIEW") riskVeto.push("Ada anomali OHLC yang memerlukan tinjauan sebelum analisis lanjut.");
  if (report.source !== "EODHD" || report.isRealtime !== false || report.pricing !== "UNADJUSTED_OHLC") {
    riskVeto.push("Provenance data EOD tidak sesuai kontrak yang diharapkan.");
  }
  if (coverage.status === "REVIEW_MARKET_CALENDAR") {
    dataWarnings.push("Ada tanggal Senin–Jumat tanpa candle yang belum dicocokkan dengan kalender resmi BEI.");
  }
  const missing = pillars.filter(x => x.status === "NOT_AVAILABLE").map(x => x.label);
  return {
    version: "RESEARCH_EXPERIMENTAL_V1", asset: "IDX_LONG_ONLY", asOf: report.lastTradingDate,
    action: "WAIT",
    actionReason: riskVeto.length > 0
      ? "Hard data-quality veto aktif; tidak menerbitkan rekomendasi transaksi."
      : "Tujuh pilar belum lengkap dan harga EOD bukan harga eksekusi; tidak menerbitkan rekomendasi transaksi.",
    riskVeto, dataWarnings,
    observedPillars: observed.length, totalPillars: 7,
    observationalScore: scores.length > 0 ? round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    scoreCoveragePct: round(observed.length / 7 * 100), pillars,
    forbiddenAsSignal: true, missingDomains: missing,
  };
}
