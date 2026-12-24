import type { Candle } from "./market-csv.ts";
import type { DiscoveryCandidate } from "./idx-market-discovery.ts";
import type { IdxFundamentalEvaluation } from "./idx-fundamentals.ts";
import {
  summarizeIdxWatchlistCandle,type WatchlistAutoScanSummary,
} from "./watchlist-auto-scanner.ts";

export type RankedIdxCandidate={
  symbol:string;
  name:string;
  marketCapUsd:number|null;
  sector:string|null;
  score:number;
  eligibleBuy:boolean;
  fundamentals:IdxFundamentalEvaluation|null;
  eligibilityReasons:string[];
  selectionNotes:string[];
  estimated20DayTurnoverIdr:number|null;
  entryDistancePercent:number|null;
  stopDistancePercent:number|null;
  summary:WatchlistAutoScanSummary;
};
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));

/**
 * Strict conditional BUY filter. Heuristic limits are research defaults,
 * not validated alpha or a predicted win probability. Market data is EOD.
 */
export function rankIdxCandidate(
  candidate:DiscoveryCandidate,candles:Candle[],now:Date=new Date(),
):RankedIdxCandidate{
  const summary=summarizeIdxWatchlistCandle(candidate.symbol,candles,now);
  const latest20=candles.slice(-20);
  const vols=latest20.map(v=>v.volume);
  const averageVolume=vols.length===20 && vols.every((v):v is number=>v!==null&&v>=0)
    ?vols.reduce((sum,v)=>sum+(v??0),0)/20:null;
  const turnover=averageVolume!==null?summary.close*averageVolume:null;
  const entryDistance=summary.decision==="BUY"&&summary.entry!==null && summary.close>0
    ?(summary.close-summary.entry)/summary.close*100:null;
  const stopDistance=summary.entry!==null&&summary.stopLoss!==null&&summary.entry>0
    ?(summary.entry-summary.stopLoss)/summary.entry*100:null;
  const reasons:string[]=[];
  if(summary.decision!=="BUY"||summary.entry===null
    ||summary.stopLoss===null||summary.takeProfit1===null){
    reasons.push("Belum ada setup BUY di zona support terkonfirmasi yang lolos indikator dan veto data.");
  }
  if(summary.recentQuality!=="NO_FLAGS"||summary.staleByCalendarDays)
    reasons.push("Kualitas atau usia candle terakhir belum memenuhi syarat.");
  if(averageVolume===null||averageVolume<500_000)
    reasons.push("Volume rata-rata 20 sesi di bawah 500 ribu saham atau belum tersedia.");
  if(turnover===null||turnover<1_000_000_000)
    reasons.push("Perkiraan nilai transaksi 20 sesi kurang dari Rp1 miliar/hari.");
  if(summary.close<=50)reasons.push("Harga harus di atas Rp50 (bukan sama dengan Rp50).");
  if(summary.rsi14===null||summary.rsi14<45||summary.rsi14>72)
    reasons.push("RSI14 tidak berada di rentang kerja 45–72.");
  if(summary.relativeVolume20===null||summary.relativeVolume20<0.70)
    reasons.push("RVOL20 di bawah 0,70× atau tidak tersedia.");
  if(summary.weeklyTrend==="DOWN"||summary.weeklyTrend==="INSUFFICIENT")
    reasons.push("Konteks Weekly menurun atau data 13 minggu selesai belum mencukupi.");
  // Missing entry/stop after a WAIT decision is NOT evidence of an
  // overextended BUY setup. Only evaluate distances for an actual BUY plan.
  if(summary.decision==="BUY"&&summary.entry!==null&&summary.stopLoss!==null
    &&summary.takeProfit1!==null){
    if(entryDistance===null||entryDistance<0||entryDistance>8||
      summary.entry>=summary.close)
      reasons.push("Entry harus di BAWAH penutupan EOD, maksimal 8% dari harga kini, pada support terkonfirmasi.");
    if(stopDistance===null||stopDistance<=0||stopDistance>8)
      reasons.push("Stop BUY lebih dari 8% dari entry, atau tidak valid.");
  }
  if(summary.atr14===null||summary.atr14<=0||
    summary.atr14/summary.close>0.08){
    reasons.push("ATR14 melebihi 8% penutupan, atau ATR tidak tersedia.");
  }
  const eligibleBuy=reasons.length===0;
  const rsi=summary.rsi14??50;
  const rvol=summary.relativeVolume20??0;
  const emaSeparation=summary.ema20!==null&&summary.ema50!==null
    ?(summary.ema20-summary.ema50)/summary.close*100:0;
  const score=eligibleBuy?Math.round(clamp(
    45+clamp((rvol-0.75)*8,0,16)+
    clamp(emaSeparation*3,0,14)+
    clamp((rsi-50)*0.8,0,15)+
    clamp(Math.log10((turnover??1)/1_000_000_000)*6,0,10)+
    (summary.weeklyTrend==="UP"?6:0)+
    (summary.swingPhase==="BUY_CONFIRMED_EOD"?4:0)-
    clamp((entryDistance??0)*1.5,0,10),
    0,100,
  )):0;
  const selectionNotes=[
    "Skor adalah prioritas heuristik, bukan win rate atau probabilitas naik.",
    "PANTAU BUY berarti menunggu konfirmasi. BUY TERKONFIRMASI hanya pada candle EOD, bukan order broker live; antrean, ARA/ARB dan risiko belum diverifikasi.",
    "Konfluensi Weekly (13 minggu tertutup) dan Daily masuk filter dan skor; keputusan risiko tetap manual.",
    "Harga minimum lebih dari Rp50; harga tinggi bukan veto otomatis, namun likuiditas dan risiko tetap wajib lolos.",
  ];
  if(!candidate.sector)selectionNotes.push(
    "Klasifikasi sektor belum tersedia; pembatasan konsentrasi sektor tidak bisa dipastikan.");
  return {
    symbol:candidate.symbol,name:candidate.name,
    sector:candidate.sector??null,marketCapUsd:candidate.marketCapUsd,
    score,eligibleBuy,fundamentals:null,eligibilityReasons:reasons,selectionNotes,
    estimated20DayTurnoverIdr:turnover,
    entryDistancePercent:entryDistance,stopDistancePercent:stopDistance,
    summary,
  };
}

/**
 * Cap at 2 issuers from one KNOWN sector to reduce a one-sector shortlist.
 * Unknown sectors remain eligible but must be explicitly disclosed on UI.
 * This is a screen, NOT a portfolio diversification optimizer.
 */
export function selectIdxBuyCandidates(
  results:RankedIdxCandidate[],top=5,
):RankedIdxCandidate[]{
  if(!Number.isInteger(top)||top<1||top>5)
    throw Error("Batas rekomendasi harus 1–5.");
  const sectors=new Map<string,number>();
  const eligible=results.filter(r=>r.eligibleBuy&&r.summary.decision==="BUY")
    .sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol));
  const selected:RankedIdxCandidate[]=[];
  for(const item of eligible){
    const name=item.sector?.trim().toLowerCase();
    if(name){
      const n=sectors.get(name)??0;
      if(n>=2)continue;
      sectors.set(name,n+1);
    }
    selected.push(item);
    if(selected.length>=top)break;
  }
  return selected;
}
