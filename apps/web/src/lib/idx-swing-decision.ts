import {aggregateCalendarWeeks} from "./eod-chart-quality.ts";
import {alignIdxPrice,idxTickPolicy} from "./idx-tick-size.ts";
import {calculateIndicators,type Candle} from "./market-csv.ts";
import type {AutomaticStockAnalysis} from "./automatic-stock-analysis.ts";
import type {IdxSupportPullbackPlan} from "./idx-support-pullback.ts";
import type {RecentSignalQuality} from "./recent-signal-quality.ts";

/**
 * User-selected 1W/1D price-action support strategy. All outputs are
 * historical EOD observations, never live broker prices or automatic orders.
 *
 * WATCH_BUY: conditional plan; no same-session bounce proof.
 * BUY_CONFIRMED_EOD: latest completed DAILY candle touched/reclaimed a
 * previously confirmed support with bullish body, positive change and
 * verified volume. It does NOT certify a next-session broker fill.
 */
export type IdxSwingDecision={
  version:"IDX_SWING_EOD_V1";
  symbol:string;asOf:string;referenceClose:number;isRealtime:false;
  status:"WATCH_BUY"|"BUY_CONFIRMED_EOD"|"WAIT";
  dailyTrend:AutomaticStockAnalysis["trend"];
  weeklyTrend:"UP"|"DOWN"|"MIXED"|"INSUFFICIENT";
  weeklyLastDate:string|null;weeklyWeeks:number;
  method:"CONFIRMED_PULLBACK"|"NEUTRAL_SWING_PIVOT"|"NONE";
  supportLow:number|null;supportHigh:number|null;
  entry:number|null;stopLoss:number|null;takeProfit1:number|null;takeProfit2:number|null;
  riskPerShare:number|null;rewardRisk1:number|null;
  tp1Source:"CONFIRMED_SWING_RESISTANCE"|"RISK_MULTIPLE_PROJECTION"|"NONE";
  confirmation:{
    supportTouched:boolean;bullishCandle:boolean;closeReclaimed:boolean;
    positiveCloseChange:boolean;volumeConfirmed:boolean;weeklyNotDown:boolean;
    ema20Reclaimed:boolean;
  };
  reasons:string[];warnings:string[];
  requiresManualConfirmation:true;orderReady:false;
  expiresOn:"NEXT_NEW_EOD_CANDLE";
};
const ok=(v:number|null|undefined):v is number=>v!==null&&v!==undefined&&
  Number.isFinite(v)&&v>0;
const round=(v:number)=>Math.round(v*100)/100;
const mean=(xs:number[])=>xs.reduce((a,b)=>a+b,0)/xs.length;
export function analyzeIdxSwingDecision(
  bars:Candle[],report:AutomaticStockAnalysis,pull:IdxSupportPullbackPlan,
  quality:RecentSignalQuality,now:Date=new Date(),
):IdxSwingDecision{
  const result:IdxSwingDecision={
    version:"IDX_SWING_EOD_V1",
    symbol:report.symbol,asOf:report.lastTradingDate,referenceClose:report.close,
    isRealtime:false,status:"WAIT",dailyTrend:report.trend,
    weeklyTrend:"INSUFFICIENT",weeklyLastDate:null,weeklyWeeks:0,method:"NONE",
    supportLow:null,supportHigh:null,entry:null,stopLoss:null,
    takeProfit1:null,takeProfit2:null,riskPerShare:null,rewardRisk1:null,
    tp1Source:"NONE",
    confirmation:{supportTouched:false,bullishCandle:false,
      closeReclaimed:false,positiveCloseChange:false,volumeConfirmed:false,
      weeklyNotDown:false,ema20Reclaimed:false},
    reasons:[],warnings:[],requiresManualConfirmation:true,orderReady:false,
    expiresOn:"NEXT_NEW_EOD_CANDLE",
  };
  const refuse=(reason:string)=>{result.reasons.push(reason);return result;};
  if(!Number.isFinite(now.valueOf())||bars.length<75||!ok(report.close)||
    report.close<=50||report.source!=="EODHD"||report.exchange!=="IDX"||
    report.isRealtime!==false||pull.symbol!==report.symbol||
    pull.referenceClose!==report.close||pull.asOf!==report.lastTradingDate||
    report.candlesUsed!==bars.length||
    bars.at(-1)?.time.slice(0,10)!==report.lastTradingDate||
    bars.at(-1)?.close!==report.close||
    report.staleByCalendarDays||report.lastTradeDateAgeDays>7||
    quality.recent.status!=="NO_FLAGS"||pull.status==="BLOCKED")
    return refuse("Data EOD/sumber, usia, kualitas, harga atau jumlah candle belum memenuhi syarat.");
  // Weekly bars are aggregated from the exact SAME daily provider response.
  // Exclude the in-progress calendar week: no future / partial-week leakage.
  const weeks=aggregateCalendarWeeks(bars,now).filter(w=>!w.currentCalendarWeek);
  result.weeklyWeeks=weeks.length;result.weeklyLastDate=weeks.at(-1)?.lastSessionDate??null;
  if(weeks.length>=13){
    const closes=weeks.map(w=>w.close);
    const w4=mean(closes.slice(-4)),w13=mean(closes.slice(-13));
    const last=closes.at(-1)!;
    result.weeklyTrend=last>w4&&w4>w13?"UP":
      last<w4&&w4<w13?"DOWN":"MIXED";
  }else result.warnings.push("Riwayat kurang dari 13 minggu tertutup; arah Weekly belum dapat dinilai.");
  const newest=bars.at(-1)!,previous=bars.at(-2)!;
  const latest=calculateIndicators(bars);
  if(!ok(latest.atr14)||!ok(report.ema20)||!ok(report.ema50)||
    report.rsi14===null||!Number.isFinite(report.rsi14))
    return refuse("EMA20/50, RSI14 atau ATR14 belum dapat diverifikasi.");
  if(report.trend==="DOWN"||report.trend==="INSUFFICIENT")
    return refuse("Tren Daily turun/tidak tersedia; tidak membangun rencana BUY melawan penurunan.");
  if(result.weeklyTrend==="DOWN")
    result.warnings.push("Tren Weekly turun; BUY TERKONFIRMASI ditahan sampai arah Weekly membaik.");
  if(latest.atr14/report.close>0.08)
    return refuse("ATR14 melebihi 8% EOD: volatilitas terlalu tinggi untuk rencana risiko default.");
  const tick=idxTickPolicy(report.close).tickSizeIDR;
  let low:number|null=null,high:number|null=null,entry:number|null=null;
  let stop:number|null=null,tp1:number|null=null,tp2:number|null=null;
  let source:IdxSwingDecision["tp1Source"]="NONE";
  if(pull.status==="WATCH_PULLBACK"&&
    ok(pull.zoneLow)&&ok(pull.zoneHigh)&&ok(pull.entry)&&
    ok(pull.stopLoss)&&ok(pull.takeProfit1)&&ok(pull.takeProfit2)&&
    pull.zoneLow<=pull.entry&&pull.entry<=pull.zoneHigh&&
    pull.zoneHigh<report.close&&pull.stopLoss<pull.zoneLow&&
    pull.entry<pull.takeProfit1&&pull.takeProfit1<pull.takeProfit2){
    ({zoneLow:low,zoneHigh:high,entry,stopLoss:stop,
      takeProfit1:tp1,takeProfit2:tp2,tp1Source:source}=pull);
    result.method="CONFIRMED_PULLBACK";
  }else if(pull.status==="NO_SETUP"&&pull.observedSupport&&
    report.trend==="MIXED"&&
    report.rsi14>=40&&report.rsi14<=75&&
    report.relativeVolume20!==null&&report.relativeVolume20>=0.5&&
    report.averageVolume20!==null&&report.averageVolume20*report.close>=100_000_000){
    const o=pull.observedSupport;
    if(!(ok(o.low)&&ok(o.high)&&ok(o.anchor)&&
      o.low<=o.anchor&&o.anchor<=o.high&&o.high<report.close))
      return refuse("Support observasi belum valid untuk skenario neutral.");
    low=o.low;high=o.high;
    entry=alignIdxPrice(o.anchor,tick,"DOWN");
    stop=alignIdxPrice(low-0.55*latest.atr14,tick,"DOWN");
    const risk=entry-stop;
    if(!(stop>0&&stop<low&&low<=entry&&entry<=high&&
      entry<report.close&&risk>=tick*2&&risk/entry<=0.08&&
      (report.close-entry)/report.close<=0.10)){
      return refuse("Risiko/zona support NETRAL terlalu jauh atau stop struktural tidak valid.");
    }
    // Confirmed two-right/two-left swing HIGH where possible.
    const recent=bars.slice(-100);
    const highs:number[]=[];
    for(let i=2;i<recent.length-2;i++){
      const v=recent[i].high;
      if([recent[i-2].high,recent[i-1].high,recent[i+1].high,recent[i+2].high]
          .every(x=>v>x)&&v>entry+1.48*risk)
        highs.push(alignIdxPrice(v,tick,"DOWN"));
    }
    const confirmedEntry=entry;
    if(!ok(confirmedEntry))return refuse("Entry support belum valid.");
    const resistance=highs.sort((a,b)=>a-b).find(x=>x>confirmedEntry+1.48*risk-tick);
    tp1=resistance??alignIdxPrice(entry+1.6*risk,tick,"UP");
    tp2=alignIdxPrice(Math.max(entry+2.5*risk,tp1+tick),tick,"UP");
    source=resistance===undefined?"RISK_MULTIPLE_PROJECTION":"CONFIRMED_SWING_RESISTANCE";
    result.method="NEUTRAL_SWING_PIVOT";
    result.warnings.push(
      "Tren EMA Daily campuran: level hanya SKENARIO bersyarat, bukan rekomendasi BUY sekarang.");
  }else{
    return refuse(pull.reasons[0]??pull.vetoes[0]??
      "Support EOD yang relevan belum tersedia untuk strategi Daily–Weekly.");
  }
  if(!ok(low)||!ok(high)||!ok(entry)||!ok(stop)||!ok(tp1)||!ok(tp2)||
    !(stop<low&&low<=entry&&entry<=high&&high<report.close&&
      entry<tp1&&tp1<tp2))
    return refuse("Level support, entry, stop dan target tidak konsisten.");
  const risk=entry-stop;
  if(risk/entry>0.08||(report.close-entry)/report.close>0.10||
    (tp1-entry)/risk<1.48)
    return refuse("Rasio imbal hasil/risiko atau jarak entry belum memenuhi syarat.");
  result.supportLow=low;result.supportHigh=high;result.entry=entry;
  result.stopLoss=stop;result.takeProfit1=tp1;result.takeProfit2=tp2;
  result.riskPerShare=round(risk);result.rewardRisk1=round((tp1-entry)/risk);
  result.tp1Source=source;
  const prior20=bars.slice(-21,-1).map(x=>x.volume);
  const avg=prior20.length===20&&prior20.every((x):x is number=>x!==null&&x>=0)
    ?mean(prior20):null;
  const check=result.confirmation;
  check.supportTouched=newest.low<=high&&newest.high>=low;
  check.bullishCandle=newest.close>newest.open;
  check.closeReclaimed=newest.close>high;
  check.positiveCloseChange=newest.close>previous.close;
  check.volumeConfirmed=avg!==null&&avg>0&&newest.volume!==null&&
    newest.volume>=0.9*avg;
  check.weeklyNotDown=result.weeklyTrend!=="DOWN"&&result.weeklyTrend!=="INSUFFICIENT";
  check.ema20Reclaimed=newest.close>report.ema20;
  // A neutral EMA structure can publish a CONDITIONAL SUPPORT PLAN but cannot
  // escalate to a confirmed BUY, even if one daily candle rebounded.
  const confirmed=report.trend==="UP"&&Object.values(check).every(Boolean)&&
    report.rsi14>=45&&report.rsi14<=75;
  result.status=confirmed?"BUY_CONFIRMED_EOD":"WATCH_BUY";
  result.reasons.push(confirmed?
    "Reaksi bullish candle Daily terakhir pada support dengan volume terukur dan konteks Weekly tidak turun. Konfirmasi hanya EOD, bukan broker live.":
    "Pantau kembali support dan verifikasi pantulan candle Daily serta volume; tidak semua syarat konfirmasi terpenuhi.");
  if(source==="RISK_MULTIPLE_PROJECTION")
    result.warnings.push("TP1 hanya proyeksi ≥1,48R; bukan resistance pasar yang terverifikasi.");
  result.warnings.push(
    "Data harga berasal dari EODHD tidak real-time. Tidak ada order broker, tidak ada janji fill stop, dan perlu konfirmasi manual.");
  return result;
}
