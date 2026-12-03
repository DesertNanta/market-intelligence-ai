import type { ChartBar } from "./eod-chart-quality.ts";

export type BacktestCosts = {
  startingCapitalIDR: number;
  buyFeePercent: number;
  sellFeePercent: number;
  slippagePercent: number;
};
export type BacktestOptions = { tradingStartIndex?: number };
export type EquityPoint = { date: string; equityIDR: number; cashIDR: number; shares: number };
export type BacktestTrade = {
  signalEntryDate: string;
  executionEntryDate: string;
  entryPrice: number;
  signalExitDate: string;
  executionExitDate: string;
  exitPrice: number;
  shares: number;
  entryCostIDR: number;
  exitProceedsIDR: number;
  netPnlIDR: number;
  netReturnPct: number;
};
export type BacktestResult = {
  strategy: "EMA20_EMA50_CLOSE_CROSS_NEXT_OPEN_LONG_ONLY_V1";
  asset: "IDX";
  marketData: "UNADJUSTED_EODHD_RESEARCH";
  firstDate: string;
  lastDate: string;
  candlesUsed: number;
  startingCapitalIDR: number;
  endingMarkedEquityIDR: number;
  endingCashIDR: number;
  totalReturnPct: number;
  maxDrawdownPct: number;
  closedTrades: number;
  winningTrades: number;
  winRatePct: number | null;
  openShares: number;
  unrealizedPnlIDR: number | null;
  unfilledEndOfSeriesSignal: "ENTER" | "EXIT" | null;
  skippedEntriesForCapital: number;
  trades: BacktestTrade[];
  equityCurve: EquityPoint[];
  tradingStartDate: string;
  warmupBarsUsed: number;
  caveats: string[];
};
const notes = [
  "Penilaian strategi ini simulasi historis; bukan prediksi, rekomendasi, atau sinyal perdagangan.",
  "Sinyal crossover dihitung setelah candle EOD ditutup; eksekusi diasumsikan baru pada OPEN candle berikutnya.",
  "Data OHLC unadjusted dapat terdistorsi split, dividen, suspensi, atau kesalahan penyedia.",
  "Hanya LONG saham BEI, tanpa short, leverage, margin, order book atau lot fraksional.",
  "Biaya transaksi dan slippage memakai persentase input. Pajak, tick ladder, likuiditas dan kegagalan fill tidak dimodelkan.",
  "Posisi terbuka terakhir hanya ditandai ke harga close terakhir, bukan dianggap sudah dijual.",
];

function emaSeries(bars: ChartBar[], period: number): Array<number | null> {
  let total = 0;
  let current = 0;
  const arr: Array<number | null> = [];
  for (let i = 0; i < bars.length; i++) {
    const price = bars[i].close;
    if (i < period) {
      total += price;
      if (i === period - 1) {
        current = total / period;
        arr.push(current);
      } else arr.push(null);
    } else {
      current = price * (2 / (period + 1)) + current * (1 - 2 / (period + 1));
      arr.push(current);
    }
  }
  return arr;
}

function validate(bars: ChartBar[], costs: BacktestCosts): void {
  if (bars.length < 60 || bars.length > 2000) throw new Error("Backtest membutuhkan 60–2000 candle EOD yang asli.");
  if (!Number.isFinite(costs.startingCapitalIDR) || costs.startingCapitalIDR <= 0) {
    throw new Error("Modal harus berupa nilai Rupiah positif.");
  }
  for (const field of ["buyFeePercent", "sellFeePercent", "slippagePercent"] as const) {
    const v = costs[field];
    if (!Number.isFinite(v) || v < 0 || v > 2) {
      throw new Error("Asumsi biaya dan slippage harus bernilai 0–2% masing-masing.");
    }
  }
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const time = Date.parse(b.date + "T00:00:00.000Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date) || !Number.isFinite(time)
      || new Date(time).toISOString().slice(0, 10) !== b.date
      || [b.open,b.high,b.low,b.close].some(v=>!Number.isFinite(v)||v<=0)
      || b.high < Math.max(b.open,b.close,b.low) || b.low > Math.min(b.open,b.close,b.high)
      || (i>0 && b.date <= bars[i-1].date)) {
      throw new Error("Candle backtest tidak valid, duplikat atau tidak berurutan.");
    }
  }
}

/**
 * Independent historical research. No future-close entry fills.
 * Decisions at daily close[i] are executed only at daily open[i+1].
 */
export function runIdxEmaBacktest(
  bars: ChartBar[], costs: BacktestCosts, options: BacktestOptions = {},
): BacktestResult {
  validate(bars, costs);
  const startIndex = options.tradingStartIndex ?? 0;
  if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex >= bars.length
    || (startIndex !== 0 && startIndex < 50)) {
    throw new Error("Indeks awal simulasi harus valid dan menyediakan minimal 50 candle warmup EMA.");
  }
  const e20 = emaSeries(bars,20);
  const e50 = emaSeries(bars,50);
  const buyFee = costs.buyFeePercent / 100;
  const sellFee = costs.sellFeePercent / 100;
  const slip = costs.slippagePercent / 100;
  let cash = costs.startingCapitalIDR;
  let shares = 0;
  let peakEquity = cash;
  let maxDrawdown = 0;
  let pending: { kind: "ENTER" | "EXIT"; signalDate: string } | null = null;
  let openTrade: { signalDate: string; executionDate: string; entryPrice: number; cost: number } | null = null;
  let unfilled: BacktestResult["unfilledEndOfSeriesSignal"] = null;
  let skippedEntriesForCapital = 0;
  const trades: BacktestTrade[] = [];
  const equityCurve: EquityPoint[] = [];

  for (let i = 0; i < bars.length; i++) {
    const row = bars[i];
    if (pending !== null) {
      if (pending.kind === "ENTER" && shares === 0) {
        const executionPrice = row.open * (1 + slip);
        const unitCost = executionPrice * (1 + buyFee);
        const lots = Math.floor(cash / (unitCost * 100));
        if (lots > 0) {
          shares = lots * 100;
          const cost = shares * unitCost;
          cash -= cost;
          openTrade = { signalDate: pending.signalDate, executionDate: row.date,
            entryPrice: executionPrice, cost };
        } else skippedEntriesForCapital++;
      } else if (pending.kind === "EXIT" && shares > 0 && openTrade !== null) {
        const executionPrice = row.open * (1 - slip);
        const proceeds = shares * executionPrice * (1 - sellFee);
        const pnl = proceeds - openTrade.cost;
        trades.push({
          signalEntryDate: openTrade.signalDate,
          executionEntryDate: openTrade.executionDate,
          entryPrice: openTrade.entryPrice,
          signalExitDate: pending.signalDate,
          executionExitDate: row.date,
          exitPrice: executionPrice, shares,
          entryCostIDR: openTrade.cost, exitProceedsIDR: proceeds, netPnlIDR: pnl,
          netReturnPct: 100 * pnl / openTrade.cost,
        });
        cash += proceeds;
        shares = 0; openTrade = null;
      }
      pending = null;
    }

    if (i >= 50 && i >= startIndex) {
      const prev20 = e20[i-1], prev50 = e50[i-1], cur20 = e20[i], cur50 = e50[i];
      if (prev20 !== null && prev50 !== null && cur20 !== null && cur50 !== null) {
        if (shares === 0 && prev20 <= prev50 && cur20 > cur50) {
          pending = { kind: "ENTER", signalDate: row.date };
        } else if (shares > 0 && prev20 >= prev50 && cur20 < cur50) {
          pending = { kind: "EXIT", signalDate: row.date };
        }
      }
    }
    const equityAtClose = cash + shares * row.close;
    peakEquity = Math.max(peakEquity, equityAtClose);
    if (peakEquity > 0) {
      maxDrawdown = Math.max(maxDrawdown, (peakEquity - equityAtClose)/peakEquity * 100);
    }
    if (i >= startIndex) {
      equityCurve.push({ date: row.date, equityIDR: equityAtClose, cashIDR: cash, shares });
    }
  }
  if (pending !== null) unfilled = pending.kind;
  const endingMarkedEquityIDR = cash + shares * bars[bars.length-1].close;
  const wins = trades.filter(t => t.netPnlIDR > 0).length;
  return {
    strategy: "EMA20_EMA50_CLOSE_CROSS_NEXT_OPEN_LONG_ONLY_V1",
    asset:"IDX", marketData:"UNADJUSTED_EODHD_RESEARCH",
    firstDate: bars[0].date, lastDate:bars[bars.length-1].date,
    candlesUsed:bars.length,
    startingCapitalIDR:costs.startingCapitalIDR,
    endingMarkedEquityIDR, endingCashIDR:cash,
    totalReturnPct:(endingMarkedEquityIDR / costs.startingCapitalIDR - 1)*100,
    maxDrawdownPct:maxDrawdown,
    closedTrades:trades.length, winningTrades:wins,
    winRatePct:trades.length ? wins/trades.length*100 : null,
    openShares:shares,
    unrealizedPnlIDR:openTrade !== null ? shares * bars[bars.length-1].close - openTrade.cost : null,
    unfilledEndOfSeriesSignal:unfilled, skippedEntriesForCapital,
    trades, equityCurve, tradingStartDate: bars[startIndex].date,
    warmupBarsUsed: startIndex, caveats:notes,
  };
}
