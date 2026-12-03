import type { ChartBar } from "./eod-chart-quality.ts";
import { runIdxEmaBacktest, type BacktestCosts, type BacktestResult } from "./idx-eod-backtest.ts";

export type BuyHoldReference = {
  policy: "NEXT_OPEN_AFTER_FIRST_ELIGIBLE_SIGNAL";
  status: "EXECUTABLE_SIMULATION" | "INSUFFICIENT_LOTS";
  referenceSignalDate: string;
  simulatedEntryDate: string;
  simulatedEntryPrice: number;
  shares: number;
  endingMarkedEquityIDR: number;
  returnPct: number | null;
};
export type BacktestSegment = {
  firstDate: string;
  lastDate: string;
  tradingSessions: number;
  emaWarmupSessions: number;
  strategy: BacktestResult;
  passiveReference: BuyHoldReference;
  strategyMinusPassivePctPoints: number | null;
};
export type BacktestHoldoutReview =
  | {
      status: "INSUFFICIENT";
      message: string;
      partition: "CHRONOLOGICAL_70_30_FIXED_NO_OPTIMIZATION";
      dataSessionCount: number;
      minimumRequired: number;
    }
  | {
      status: "AVAILABLE";
      message: string;
      partition: "CHRONOLOGICAL_70_30_FIXED_NO_OPTIMIZATION";
      dataSessionCount: number;
      splitIndex: number;
      splitDate: string;
      inSample: BacktestSegment;
      holdout: BacktestSegment;
      caveats: string[];
    };

const minimumSessions = 130;
const caveats = [
  "Pembagian 70/30 ini tetap pada urutan waktu; parameter EMA20/50 tidak disetel memakai holdout.",
  "Holdout adalah simulasi retrospektif di dataset yang sama, bukan pengujian live atau bukti profit masa depan.",
  "EMA holdout memakai sejarah sebelum titik potong hanya sebagai warmup matematis; tidak membawa posisi atau profit dari segmen awal.",
  "Pembanding pasif membeli setelah sinyal referensi pertama pada OPEN sesi berikutnya dengan biaya dan slippage yang sama; tidak dipaksa menjual di akhir.",
  "Strategi dan pembanding memakai modal awal yang sama di masing-masing segmen, tanpa leverage dan dibulatkan ke kelipatan 100 saham.",
  "History OHLC tidak disesuaikan split/dividen, likuiditas dan risiko gap tidak sepenuhnya dimodelkan.",
];

/** Passive long-only *simulation*, not an investment recommendation. */
export function simulatePassiveReference(
  bars: ChartBar[], costs: BacktestCosts, eligibleSignalIndex: number,
): BuyHoldReference {
  if (!Number.isInteger(eligibleSignalIndex) || eligibleSignalIndex < 0
    || eligibleSignalIndex + 1 >= bars.length) {
    throw new Error("Indeks pembanding pasif tidak valid.");
  }
  // Input validation and chronology is inherited from the same strategy engine;
  // avoid a separate looser price/fee validation pathway.
  runIdxEmaBacktest(bars, costs);
  const referenceSignalDate = bars[eligibleSignalIndex].date;
  const execution = bars[eligibleSignalIndex + 1];
  const price = execution.open * (1 + costs.slippagePercent / 100);
  const grossCostPerShare = price * (1 + costs.buyFeePercent / 100);
  const shares = Math.floor(costs.startingCapitalIDR / (100 * grossCostPerShare)) * 100;
  const status = shares > 0 ? "EXECUTABLE_SIMULATION" : "INSUFFICIENT_LOTS";
  const cash = costs.startingCapitalIDR - shares * grossCostPerShare;
  const equity = cash + shares * bars[bars.length - 1].close;
  return {
    policy: "NEXT_OPEN_AFTER_FIRST_ELIGIBLE_SIGNAL", status, referenceSignalDate,
    simulatedEntryDate: execution.date, simulatedEntryPrice: price,
    shares, endingMarkedEquityIDR: equity,
    returnPct: shares > 0 ? (equity / costs.startingCapitalIDR - 1) * 100 : null,
  };
}

function createSegment(
  allBars: ChartBar[], costs: BacktestCosts,
  sample: "IN_SAMPLE" | "HOLDOUT", splitIndex: number,
): BacktestSegment {
  if (sample === "IN_SAMPLE") {
    const sliced = allBars.slice(0, splitIndex);
    const strategy = runIdxEmaBacktest(sliced, costs);
    const passiveReference = simulatePassiveReference(sliced, costs, 50);
    return {
      firstDate: sliced[0].date, lastDate: sliced[sliced.length - 1].date,
      tradingSessions: sliced.length, emaWarmupSessions: 50,
      strategy, passiveReference,
      strategyMinusPassivePctPoints: passiveReference.returnPct === null ? null
        : strategy.totalReturnPct - passiveReference.returnPct,
    };
  }
  // Important: the full past is made available ONLY to initialize EMA.
  // Trading and booked P/L cannot begin before splitIndex.
  const strategy = runIdxEmaBacktest(allBars, costs, { tradingStartIndex: splitIndex });
  const passiveReference = simulatePassiveReference(allBars, costs, splitIndex);
  return {
    firstDate: allBars[splitIndex].date,
    lastDate: allBars[allBars.length - 1].date,
    tradingSessions: allBars.length - splitIndex, emaWarmupSessions: splitIndex,
    strategy, passiveReference,
    strategyMinusPassivePctPoints: passiveReference.returnPct === null ? null
      : strategy.totalReturnPct - passiveReference.returnPct,
  };
}

/**
 * Fixed 70/30 *chronological* evaluation, avoiding parameter search over test data.
 * Not a walk-forward optimizer; the final 30% is never used to tune EMA periods.
 */
export function evaluateIdxEmaHoldout(
  bars: ChartBar[], costs: BacktestCosts,
): BacktestHoldoutReview {
  if (bars.length < minimumSessions) {
    return {
      status: "INSUFFICIENT", dataSessionCount: bars.length,
      minimumRequired: minimumSessions,
      partition: "CHRONOLOGICAL_70_30_FIXED_NO_OPTIMIZATION",
      message: "Butuh setidaknya 130 candle EOD untuk pembagian historis 70/30 dan pemanasan EMA.",
    };
  }
  const splitIndex = Math.floor(bars.length * 0.7);
  const inSample = createSegment(bars, costs, "IN_SAMPLE", splitIndex);
  const holdout = createSegment(bars, costs, "HOLDOUT", splitIndex);
  return {
    status: "AVAILABLE",
    message: "Perbandingan retrospektif 70/30, bukan estimasi imbal hasil atau rekomendasi transaksi.",
    partition: "CHRONOLOGICAL_70_30_FIXED_NO_OPTIMIZATION",
    dataSessionCount: bars.length,
    splitIndex, splitDate: bars[splitIndex].date,
    inSample, holdout, caveats,
  };
}
