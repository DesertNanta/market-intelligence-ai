import { generateConditionalEodPlan, type ConditionalTradePlan, type EodTradeSetup } from "./conditional-trade-plan.ts";
import { inspectCandleQuality } from "./eod-chart-quality.ts";
import { inspectRecentSignalQuality } from "./recent-signal-quality.ts";
import type { Candle } from "./market-csv.ts";

export type NextSessionOutcomeStatus =
  | "NO_TRIGGER"
  | "ENTRY_RANGE_ONLY"
  | "TP1_RANGE_TOUCHED"
  | "TP2_RANGE_TOUCHED"
  | "STOP_RANGE_TOUCHED"
  | "AMBIGUOUS_INTRABAR"
  | "OPEN_GAP_UNPRICED"
  | "EXIT_ALERT_RANGE_TOUCHED";

export type HistoricalPlanObservation = {
  signalDate: string;
  followingSessionDate: string;
  decision: "BUY" | "SELL";
  positionMeaning: "IDX_BUY_LONG" | "IDX_SELL_EXIT_ONLY" | "XAUUSD_BUY_LONG" | "XAUUSD_SELL_SHORT";
  status: NextSessionOutcomeStatus;
  entry: number;
  observedOpen: number;
  observedHigh: number;
  observedLow: number;
  note: string;
};

export type SignalOutcomeAudit = {
  version: "EOD_NEXT_SESSION_RANGE_AUDIT_V1";
  market: "IDX" | "XAUUSD";
  symbol: string;
  asOfLastEodSession: string | null;
  evaluationWindow: "UP_TO_120_PREVIOUS_NEXT_SESSIONS";
  researchOnly: true;
  evaluatedSignalDates: number;
  qualifyingPlans: number;
  outcomes: Record<NextSessionOutcomeStatus, number>;
  observations: HistoricalPlanObservation[];
  observationsTruncated: boolean;
  limitations: string[];
};

const statuses: NextSessionOutcomeStatus[] = [
  "NO_TRIGGER", "ENTRY_RANGE_ONLY", "TP1_RANGE_TOUCHED", "TP2_RANGE_TOUCHED",
  "STOP_RANGE_TOUCHED", "AMBIGUOUS_INTRABAR", "OPEN_GAP_UNPRICED",
  "EXIT_ALERT_RANGE_TOUCHED",
];

function assertNextBar(plan: ConditionalTradePlan, next: Candle): string {
  const date = next.time.slice(0, 10);
  const day = Date.parse(date + "T00:00:00.000Z");
  if (!plan.referenceDate || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !Number.isFinite(day) || new Date(day).toISOString().slice(0,10) !== date
    || date <= plan.referenceDate
    || !Number.isFinite(next.epoch)
    || new Date(next.epoch).toISOString().slice(0,10) !== date
    || ![next.open,next.high,next.low,next.close].every(v=>Number.isFinite(v)&&v>0)
    || next.high < Math.max(next.open,next.low,next.close)
    || next.low > Math.min(next.open,next.high,next.close)) {
    throw new Error("Tidak dapat mengaudit outcome dari candle berikutnya yang tidak valid/berurutan.");
  }
  return date;
}

function classifyEodTouch(setup: EodTradeSetup, bar: Candle):
  { status: NextSessionOutcomeStatus; note: string } {
  const buy = setup.direction === "BUY";
  const touchedEntry = buy ? bar.high >= setup.entry : bar.low <= setup.entry;
  if (!touchedEntry) {
    return {
      status: "NO_TRIGGER",
      note: "Rentang sesi berikutnya tidak menyentuh level entry. Tidak ada entry teramati.",
    };
  }
  // When the market opens *past* a stop-entry level, the theoretical entry
  // price is not fillable at that level. Do not count TP/SL as realized.
  const openedBeyond = buy ? bar.open > setup.entry : bar.open < setup.entry;
  if (openedBeyond) {
    return {
      status: "OPEN_GAP_UNPRICED",
      note: "Pembukaan melewati harga entry. Harga eksekusi, slippage dan outcome riil tidak diketahui.",
    };
  }
  const tp1 = buy ? bar.high >= setup.takeProfit1 : bar.low <= setup.takeProfit1;
  const tp2 = buy ? bar.high >= setup.takeProfit2 : bar.low <= setup.takeProfit2;
  const stop = buy ? bar.low <= setup.stopLoss : bar.high >= setup.stopLoss;

  if (stop && (tp1 || tp2)) {
    return {
      status: "AMBIGUOUS_INTRABAR",
      note: "TP dan SL sama-sama masuk rentang OHLC berikutnya; urutan sentuhan tidak dapat diketahui dari EOD.",
    };
  }
  // If breakout entry occurs after opening, a stop-range touch could have
  // preceded entry. Mark ambiguous instead of assuming a loss.
  if (stop && (buy ? bar.open < setup.entry : bar.open > setup.entry)) {
    return {
      status: "AMBIGUOUS_INTRABAR",
      note: "SL mungkin tersentuh sebelum breakout entry; urutan intraday tidak tersedia.",
    };
  }
  if (tp2) {
    return {
      status: "TP2_RANGE_TOUCHED",
      note: "Rentang OHLC melampaui level TP2 setelah menembus entry secara geometris; bukan bukti fill atau laba.",
    };
  }
  if (tp1) {
    return {
      status: "TP1_RANGE_TOUCHED",
      note: "Rentang OHLC melampaui level TP1 setelah menembus entry secara geometris; bukan bukti fill atau laba.",
    };
  }
  if (stop) {
    return {
      status: "STOP_RANGE_TOUCHED",
      note: "Entry pada OPEN yang sesuai diikuti rentang menyentuh SL; eksekusi nyata belum dapat dipastikan.",
    };
  }
  return {
    status: "ENTRY_RANGE_ONLY",
    note: "Harga entry tersentuh dalam rentang sesi berikutnya, tanpa observasi TP/SL; posisi tidak diasumsikan terbuka.",
  };
}

/**
 * Evaluate a plan created strictly before the observed next EOD candle.
 * Watch-only WAIT levels are not treated as issued trades.
 */
export function inspectNextSessionOutcome(
  plan: ConditionalTradePlan, following: Candle,
): HistoricalPlanObservation | null {
  if (plan.decision === "WAIT" || (!plan.mainSetup && !plan.stockExitAlert)) return null;
  const followingSessionDate = assertNextBar(plan, following);
  if (plan.stockExitAlert) {
    const threshold = plan.stockExitAlert.belowPrice;
    return {
      signalDate: plan.referenceDate!,
      followingSessionDate, decision: "SELL", positionMeaning: "IDX_SELL_EXIT_ONLY",
      status: following.low < threshold ? "EXIT_ALERT_RANGE_TOUCHED" : "NO_TRIGGER",
      entry: threshold, observedOpen: following.open, observedHigh: following.high,
      observedLow: following.low,
      note: following.low < threshold
        ? "Level keluar saham masuk rentang sesi berikutnya; bukan bukti order jual, harga fill atau short."
        : "Rentang sesi berikutnya tidak menembus level exit saham.",
    };
  }
  const setup = plan.mainSetup!;
  const evaluated = classifyEodTouch(setup, following);
  return {
    signalDate: plan.referenceDate!, followingSessionDate,
    decision: setup.direction, positionMeaning:
      plan.market === "IDX" ? "IDX_BUY_LONG"
        : setup.direction === "BUY" ? "XAUUSD_BUY_LONG" : "XAUUSD_SELL_SHORT",
    status: evaluated.status, entry: setup.entry,
    observedOpen: following.open, observedHigh: following.high, observedLow: following.low,
    note: evaluated.note,
  };
}

/**
 * Rebuild up to 120 prior signal snapshots from STRICT historical prefixes.
 * At date t, the engine never sees candle t+1 until it evaluates the result.
 * Excludes the current live/unexpired plan from observed outcomes.
 */
export function auditConditionalPlanHistory(
  market: "IDX" | "XAUUSD", symbol: string, candles: Candle[],
): SignalOutcomeAudit {
  const counts = Object.fromEntries(statuses.map(status => [status, 0])) as Record<NextSessionOutcomeStatus, number>;
  const observations: HistoricalPlanObservation[] = [];
  const begin = Math.max(54, candles.length - 121);
  let evaluatedSignalDates = 0;
  let qualifyingPlans = 0;

  for (let i = begin; i < candles.length - 1; i++) {
    const prefix = candles.slice(0,i+1);
    const signalDate = prefix[prefix.length - 1].time.slice(0,10);
    const signalClock = new Date(signalDate + "T12:00:00.000Z");
    const quality = inspectCandleQuality(prefix);
    const scoped = inspectRecentSignalQuality(prefix, quality);
    const plan = generateConditionalEodPlan(market,symbol,prefix,scoped.recent,signalClock);
    evaluatedSignalDates++;
    const observation = inspectNextSessionOutcome(plan,candles[i+1]);
    if (!observation) continue;
    qualifyingPlans++;
    counts[observation.status]++;
    observations.push(observation);
  }
  return {
    version: "EOD_NEXT_SESSION_RANGE_AUDIT_V1",
    market,symbol,asOfLastEodSession: candles.at(-1)?.time.slice(0,10)??null,
    evaluationWindow: "UP_TO_120_PREVIOUS_NEXT_SESSIONS",
    researchOnly: true,evaluatedSignalDates,qualifyingPlans,
    outcomes:counts,observations:observations.slice(-12),
    observationsTruncated:observations.length>12,
    limitations: [
      "Hanya skenario yang memenuhi aturan pada penutupan hari t dan diuji pada candle harian berikutnya t+1; tidak memakai data masa depan saat menerbitkan skenario.",
      "Setup berlaku maksimum satu candle EOD berikutnya; bukan pengawasan intraday, notifikasi atau bukti order broker.",
      "Sentuhan OHLC tidak memastikan harga fill, volume tersedia, spread, margin, biaya, atau posisi pengguna.",
      "Jika entry tercapai sesudah pembukaan lalu rentang juga menyentuh SL, urutannya tidak diketahui: AMBIGUOUS, bukan diasumsikan rugi.",
      "Ketika OPEN melewati entry, level EOD tidak boleh diasumsikan bisa dieksekusi: OPEN_GAP_UNPRICED.",
      "Tidak menghitung kemenangan, win rate atau probabilitas keberhasilan berdasarkan sentuhan rentang OHLC.",
      market==="IDX"
        ? "Saham BEI SELL adalah alert keluar dari kepemilikan, bukan short. Corporate action/tick/fee belum diverifikasi."
        : "OTC XAUUSD.FOREX EOD bukan broker bid/ask; berita CPI/NFP/FOMC, spread dan swap belum diperhitungkan.",
    ],
  };
}
