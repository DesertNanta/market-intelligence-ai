import { analyzeIdxEod } from "./automatic-stock-analysis.ts";
import { inspectCandleQuality } from "./eod-chart-quality.ts";
import { inspectRecentSignalQuality } from "./recent-signal-quality.ts";
import { generateConditionalEodPlan } from "./conditional-trade-plan.ts";
import {analyzeIdxSupportPullback} from "./idx-support-pullback.ts";
import {analyzeIdxSwingDecision} from "./idx-swing-decision.ts";
import type { Candle } from "./market-csv.ts";

export const MAX_AUTO_SCAN_STOCKS=5;
const stockSymbol=/^[A-Z0-9]{2,7}(?:\.JK)?$/;

export type WatchlistAutoScanSummary={
  symbol:string;
  source:"EODHD";
  timeframe:"1day";
  isRealtime:false;
  close:number;
  lastTradingDate:string;
  staleByCalendarDays:boolean;
  changePercent:number;
  ema20:number|null;
  ema50:number|null;
  rsi14:number|null;
  atr14:number|null;
  relativeVolume20:number|null;
  recentQuality:"NO_FLAGS"|"REVIEW";
  olderQualityFlags:number;
  decision:"BUY"|"SELL"|"WAIT";
  swingPhase:"WATCH_BUY"|"BUY_CONFIRMED_EOD"|"WAIT";
  weeklyTrend:"UP"|"DOWN"|"MIXED"|"INSUFFICIENT";
  stockExitOnly:boolean;
  entry:number|null;
  stopLoss:number|null;
  takeProfit1:number|null;
  takeProfit2:number|null;
  comment:string;
};

export function pickIdxWatchlistTargets(
  settings:unknown,limit:number=MAX_AUTO_SCAN_STOCKS,
):string[]{
  if(!Number.isInteger(limit)||limit<1||limit>MAX_AUTO_SCAN_STOCKS)
    throw Error("Batas pemindaian harus 1–5 saham.");
  if(!Array.isArray(settings))return [];
  const selected:string[]=[];
  for(const item of settings.slice(0,100)){
    if(!item||typeof item!=="object")continue;
    const row=item as Record<string,unknown>;
    if(row.asset!=="STOCK"||typeof row.symbol!=="string"
      ||!stockSymbol.test(row.symbol))continue;
    const symbol=row.symbol.endsWith(".JK")
      ?row.symbol.slice(0,-3):row.symbol;
    if(!/^[A-Z0-9]{2,7}$/.test(symbol)||selected.includes(symbol))continue;
    selected.push(symbol);
    if(selected.length>=limit)break;
  }
  return selected;
}

/**
 * Compact research-only response. No chart bars / raw provider history,
 * no name searches and never a fabricated buy/sell quote or broker fill.
 */
export function summarizeIdxWatchlistCandle(
  symbol:string,candles:Candle[],now:Date=new Date(),
):WatchlistAutoScanSummary {
  if(!/^[A-Z0-9]{2,7}$/.test(symbol))throw Error("Ticker BEI tidak valid.");
  const report=analyzeIdxEod(symbol,symbol,candles,now);
  const full=inspectCandleQuality(candles);
  const scoped=inspectRecentSignalQuality(candles,full);
  const plan=generateConditionalEodPlan("IDX",symbol,candles,scoped.recent,now);
  const support=analyzeIdxSupportPullback(symbol,candles,report,scoped,now);
  const swing=analyzeIdxSwingDecision(candles,report,support,scoped,now);
  const validSupport=plan.vetoes.length===0&&swing.status!=="WAIT"&&
    swing.entry!==null&&swing.entry<report.close&&
    swing.stopLoss!==null&&swing.takeProfit1!==null&&
    swing.takeProfit2!==null;
  const exit=plan.stockExitAlert;
  return {
    symbol,source:"EODHD",timeframe:"1day",isRealtime:false,
    close:report.close,lastTradingDate:report.lastTradingDate,
    staleByCalendarDays:report.staleByCalendarDays,
    changePercent:report.changePercent,
    ema20:report.ema20,ema50:report.ema50,rsi14:report.rsi14,
    atr14:report.atr14,relativeVolume20:report.relativeVolume20,
    recentQuality:scoped.recent.status,
    olderQualityFlags:scoped.historicalFlagsOutsideWindow,
    decision:validSupport?"BUY":exit?"SELL":"WAIT",
    stockExitOnly:exit!==null,
    swingPhase:swing.status,weeklyTrend:swing.weeklyTrend,
    entry:validSupport?swing.entry:exit?.belowPrice??null,
    stopLoss:validSupport?swing.stopLoss:null,
    takeProfit1:validSupport?swing.takeProfit1:null,
    takeProfit2:validSupport?swing.takeProfit2:null,
    comment:validSupport?
      (swing.status==="BUY_CONFIRMED_EOD"?"BUY TERKONFIRMASI EOD":"PANTAU BUY")+
      " · support Daily/Weekly, entry bersyarat, tanpa order broker.":
      exit?"SELL/EXIT: tinjau posisi saham yang dimiliki, tanpa short.":
      "WAIT: "+(swing.reasons[0]??"")+". "+(support.observedSupport?
        "Swing low terakhir diamati "+support.observedSupport.low+
        "–"+support.observedSupport.high+" IDR, bukan entry. ":"")+
        (support.reasons[0]??support.vetoes[0]??"Tidak ada support yang tervalidasi."),

  };
}
