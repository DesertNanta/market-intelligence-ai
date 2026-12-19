import type { BacktestDataReadiness, EodBacktestProvenance } from "./idx-backtest-readiness.ts";
import type { BacktestCosts, BacktestResult } from "./idx-eod-backtest.ts";
import type { BacktestHoldoutReview } from "./idx-backtest-holdout.ts";

export type ReproducibleBacktestEvidence = {
  format: "MARKET_INTELLIGENCE_IDX_BACKTEST_EVIDENCE_V1";
  generatedAt: string;
  researchOnly: true;
  provider: "EODHD_UNADJUSTED_OHLC";
  input: {
    symbol: string;
    latestTradingDate: string;
    latestCloseIDR: number;
    firstEvaluatedDate: string;
    lastEvaluatedDate: string;
    feesAndSlippage: BacktestCosts;
  };
  readiness: BacktestDataReadiness;
  strategy: BacktestResult;
  chronologicalHoldout: BacktestHoldoutReview;
  notes: string[];
};

/**
 * Export excludes session cookies, Supabase user IDs, API tokens, complete
 * raw vendor OHLC history and other personal account data. User-entered
 * simulation capital and fee assumptions ARE included, as visibly disclosed.
 */
export function createReproducibleBacktestEvidence(
  provenance: EodBacktestProvenance,
  costs: BacktestCosts,
  readiness: BacktestDataReadiness,
  strategy: BacktestResult,
  holdout: BacktestHoldoutReview,
  generatedAt: Date = new Date(),
): ReproducibleBacktestEvidence {
  if (readiness.status === "BLOCKED") {
    throw new Error("Tidak bisa mengekspor hasil yang gagal pemeriksaan data.");
  }
  if (!Number.isFinite(generatedAt.getTime())) {
    throw new Error("Tanggal ekspor tidak valid.");
  }
  if (provenance.source !== "EODHD" || provenance.currency !== "IDR"
    || provenance.pricing !== "UNADJUSTED_OHLC" || provenance.isRealtime !== false
    || provenance.lastTradingDate !== strategy.lastDate
    || strategy.marketData !== "UNADJUSTED_EODHD_RESEARCH"
    || strategy.asset !== "IDX") {
    throw new Error("Metadata ekspor tidak sesuai hasil strategi IDX yang diverifikasi.");
  }
  if (readiness.latestTradingDate !== strategy.lastDate
    || strategy.startingCapitalIDR !== costs.startingCapitalIDR) {
    throw new Error("Snapshot dan simulasi tidak merujuk pada input yang sama.");
  }
  return {
    format: "MARKET_INTELLIGENCE_IDX_BACKTEST_EVIDENCE_V1",
    generatedAt: generatedAt.toISOString(),
    researchOnly: true,
    provider: "EODHD_UNADJUSTED_OHLC",
    input: {
      symbol: provenance.symbol,
      latestTradingDate: provenance.lastTradingDate,
      latestCloseIDR: provenance.close,
      firstEvaluatedDate: strategy.firstDate,
      lastEvaluatedDate: strategy.lastDate,
      feesAndSlippage: { ...costs },
    },
    readiness: {
      ...readiness,
      findings: readiness.findings.map(f=>({...f})),
    },
    strategy: {
      ...strategy,
      trades: strategy.trades.map(trade=>({...trade})),
      equityCurve: strategy.equityCurve.map(point=>({...point})),
      caveats: [...strategy.caveats],
    },
    chronologicalHoldout: holdout,
    notes: [
      "Dokumen ini dibuat dari hasil simulasi historis lokal, bukan bukti order yang telah terjadi.",
      "Modal simulasi dan biaya yang Anda masukkan disertakan dalam berkas ini.",
      "Tidak memuat kunci API EODHD, cookie sesi, data autentikasi atau user ID.",
      "Uji 70/30 merupakan pemisahan retrospektif dan tidak menggantikan validasi pasar live.",
      "Harga unadjusted; aksi korporasi, dividen, spread, suspensi, pajak dan kegagalan fill belum dimodelkan.",
      "Kondisi REVIEW berarti perlu pemeriksaan manual; bukan data harga terbukti salah.",
    ],
  };
}
