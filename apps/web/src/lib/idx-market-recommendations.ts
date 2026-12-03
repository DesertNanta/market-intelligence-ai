import type { Candle } from "./market-csv.ts";
import type { DiscoveryCandidate } from "./idx-market-discovery.ts";
import {
  summarizeIdxWatchlistCandle,type WatchlistAutoScanSummary,
} from "./watchlist-auto-scanner.ts";

export type RankedIdxCandidate={
  symbol:string;
  name:string;
  marketCapUsd:number|null;
  score:number;
  eligibleBuy:boolean;
  eligibilityReasons:string[];
  estimated20DayTurnoverIdr:number|null;
  summary:WatchlistAutoScanSummary;
};
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));

/** Deterministic priority SCORE, not a trained win probability or return forecast. */
export function rankIdxCandidate(
  candidate:DiscoveryCandidate,candles:Candle[],now:Date=new Date(),
):RankedIdxCandidate{
  const summary=summarizeIdxWatchlistCandle(candidate.symbol,candles,now);
  const latest20=candles.slice(-20);
  const vols=latest20.map(v=>v.volume);
  const averageVolume=vols.length===20 && vols.every((v):v is number=>v!==null&&v>=0)
    ?vols.reduce((sum,v)=>sum+(v??0),0)/20:null;
  const turnover=averageVolume!==null?summary.close*averageVolume:null;
  const reasons:string[]=[];
  if(summary.decision!=="BUY"||summary.entry===null
    ||summary.stopLoss===null||summary.takeProfit1===null){
    reasons.push("Tidak ada setup BUY EOD bersyarat yang lolos indikator dan veto data.");
  }
  if(summary.recentQuality!=="NO_FLAGS"||summary.staleByCalendarDays)
    reasons.push("Kualitas atau usia candle terakhir belum memenuhi syarat.");
  if(averageVolume===null||averageVolume<500_000)
    reasons.push("Volume rata-rata 20 sesi terlalu rendah/tidak tersedia untuk saringan ini.");
  if(turnover===null||turnover<1_000_000_000)
    reasons.push("Estimasi nilai transaksi 20 sesi di bawah Rp1 miliar/hari atau tidak tersedia.");
  if(summary.close<100)reasons.push("Harga di bawah Rp100, dikecualikan untuk saringan ini.");
  if(summary.rsi14!==null&&summary.rsi14>72)
    reasons.push("RSI14 terlalu tinggi untuk filter entry standar.");
  const eligibleBuy=reasons.length===0;
  const rsi=summary.rsi14??50;
  const rvol=summary.relativeVolume20??0;
  const emaSeparation=summary.ema20!==null&&summary.ema50!==null
    ?(summary.ema20-summary.ema50)/summary.close*100:0;
  const score=eligibleBuy?Math.round(clamp(
    45+
    clamp((rvol-0.75)*8,0,16)+
    clamp((emaSeparation)*3,0,14)+
    clamp((rsi-50)*0.8,0,15)+
    clamp(Math.log10((turnover??1)/1_000_000_000)*6,0,10),
    0,100,
  )):0;
  return {
    symbol:candidate.symbol,name:candidate.name,marketCapUsd:candidate.marketCapUsd,
    score,eligibleBuy,eligibilityReasons:reasons,
    estimated20DayTurnoverIdr:turnover,
    summary,
  };
}
export function selectIdxBuyCandidates(
  results:RankedIdxCandidate[],top=5,
):RankedIdxCandidate[]{
  if(!Number.isInteger(top)||top<1||top>5)throw Error("Batas rekomendasi harus 1–5.");
  return results.filter(r=>r.eligibleBuy&&r.summary.decision==="BUY")
    .sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol))
    .slice(0,top);
}
