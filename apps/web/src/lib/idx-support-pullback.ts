import {calculateIndicators,type Candle} from "./market-csv.ts";
import {alignIdxPrice,idxTickPolicy} from "./idx-tick-size.ts";
import type {AutomaticStockAnalysis} from "./automatic-stock-analysis.ts";
import type {RecentSignalQuality} from "./recent-signal-quality.ts";

/**
 * Conservative EOD-only BUY-on-pullback watch candidate. A support zone is
 * not an executable order, and the exact next-session broker quote is unknown.
 * At least TWO independent confirmed pivot-low bounces are required.
 */
export type IdxSupportPullbackPlan={
  version:"IDX_CONFIRMED_SUPPORT_PULLBACK_V1";
  status:"WATCH_PULLBACK"|"NO_SETUP"|"BLOCKED";
  symbol:string;asOf:string;referenceClose:number;
  zoneLow:number|null;zoneHigh:number|null;
  support:number|null;touches:number;touchDates:string[];
  entry:number|null;stopLoss:number|null;takeProfit1:number|null;takeProfit2:number|null;
  riskPerShare:number|null;rewardRisk1:number|null;rewardRisk2:number|null;
  distanceFromClosePct:number|null;tickSizeIDR:number|null;
  tp1Source:"CONFIRMED_SWING_RESISTANCE"|"NONE";
  tp2Source:"RISK_MULTIPLE_PROJECTION"|"NONE";
  confirmation:string;reasons:string[];vetoes:string[];
  expiresOn:"NEXT_NEW_EOD_CANDLE";
  isRealtime:false;requiresManualConfirmation:true;orderReady:false;
};
type Pivot={index:number;price:number;date:string};
const dayMs=86_400_000;
const round=(x:number)=>Math.round(x*100)/100;
const positive=(v:number|null):v is number=>v!==null&&Number.isFinite(v)&&v>0;
function pivots(bars:Candle[],side:"LOW"|"HIGH"):Pivot[]{
  const out:Pivot[]=[];
  for(let i=2;i<bars.length-2;i++){
    const value=side==="LOW"?bars[i].low:bars[i].high;
    const others=[bars[i-2],bars[i-1],bars[i+1],bars[i+2]]
      .map(v=>side==="LOW"?v.low:v.high);
    if(others.every(v=>side==="LOW"?value<v:value>v)){
      out.push({index:i,price:value,date:bars[i].time.slice(0,10)});
    }
  }
  return out;
}
function median(values:number[]){
  const sorted=[...values].sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
function orderedAndValid(bars:Candle[]){
  return bars.every((row,i)=>Number.isFinite(row.epoch)&&
    [row.open,row.high,row.low,row.close].every(v=>Number.isFinite(v)&&v>0)&&
    row.high>=Math.max(row.low,row.open,row.close)&&
    row.low<=Math.min(row.high,row.open,row.close)&&
    (i===0||row.epoch>bars[i-1].epoch));
}
export function analyzeIdxSupportPullback(
  symbol:string,bars:Candle[],report:AutomaticStockAnalysis,
  quality:RecentSignalQuality,now:Date=new Date(),
):IdxSupportPullbackPlan{
  const base:IdxSupportPullbackPlan={
    version:"IDX_CONFIRMED_SUPPORT_PULLBACK_V1",
    status:"NO_SETUP",symbol,asOf:report.lastTradingDate,
    referenceClose:report.close,
    zoneLow:null,zoneHigh:null,support:null,touches:0,touchDates:[],
    entry:null,stopLoss:null,takeProfit1:null,takeProfit2:null,
    riskPerShare:null,rewardRisk1:null,rewardRisk2:null,
    distanceFromClosePct:null,tickSizeIDR:null,
    tp1Source:"NONE",tp2Source:"NONE",
    confirmation:"Tunggu harga kembali ke zona support, kemudian verifikasi pantulan bullish, volume, ask broker, spread dan berita. JANGAN pasang buy limit buta sebelum dukungan harga terkonfirmasi.",
    reasons:[],vetoes:[],expiresOn:"NEXT_NEW_EOD_CANDLE",
    isRealtime:false,requiresManualConfirmation:true,orderReady:false,
  };
  const block=(message:string)=>{
    base.status="BLOCKED";base.vetoes.push(message);return base;
  };
  const reject=(message:string)=>{base.reasons.push(message);return base;};
  if(!Number.isFinite(now.valueOf()))return block("Waktu evaluasi tidak valid.");
  if(symbol!==report.symbol||report.exchange!=="IDX"||
    report.source!=="EODHD"||report.pricing!=="UNADJUSTED_OHLC"||
    report.isRealtime!==false||!positive(report.close)||
    report.candlesUsed!==bars.length)
    return block("Identitas saham, sumber atau jumlah candle tidak sinkron.");
  if(bars.length<75||!orderedAndValid(bars))
    return block("Minimal 75 candle EOD terurut dan OHLC valid diperlukan.");
  const last=bars.at(-1)!;
  if(last.time.slice(0,10)!==report.lastTradingDate||last.close!==report.close)
    return block("Harga/tanggal penutupan tidak cocok dengan laporan saham.");
  const nowDay=Date.parse(now.toISOString().slice(0,10)+"T00:00:00Z");
  const lastDay=Date.parse(report.lastTradingDate+"T00:00:00Z");
  if(!Number.isFinite(lastDay)||lastDay>nowDay||
    (nowDay-lastDay)/dayMs>7||report.staleByCalendarDays)
    return block("Data EOD telah kedaluwarsa atau tanggal tidak valid.");
  if(quality.recent.status!=="NO_FLAGS")
    return block("Anomali pada 30 sesi EOD terakhir perlu ditinjau.");
  const {ema20,ema50,rsi14,atr14}=calculateIndicators(bars);
  if(!positive(ema20)||!positive(ema50)||!positive(atr14)||
    rsi14===null||!Number.isFinite(rsi14))
    return block("EMA20/50, RSI14 atau ATR14 belum lengkap.");
  if(report.trend!=="UP"||!(report.close>ema20&&ema20>ema50)||
    rsi14<45||rsi14>75)
    return reject("Tren naik/RSI belum cukup sehat untuk buy on pullback. Jangan menangkap saham yang masih turun.");
  if(atr14/report.close>0.08)
    return reject("ATR14 melebihi 8% penutupan: volatilitas terlalu tinggi untuk setup default.");
  if(report.relativeVolume20===null||report.relativeVolume20<0.6||
    report.averageVolume20===null||
    report.averageVolume20*report.close<100_000_000)
    return reject("Bukti partisipasi/likuiditas kurang: butuh RVOL20 ≥0,60× dan estimasi nilai transaksi ≥Rp100 juta/sesi.");
  const tick=idxTickPolicy(report.close).tickSizeIDR;
  const recent=bars.slice(-100);
  const lows=pivots(recent,"LOW"),highs=pivots(recent,"HIGH");
  const tolerance=Math.max(atr14*0.55,report.close*0.006,2*tick);
  type Candidate={support:number;touches:Pivot[];zoneLow:number;zoneHigh:number;entry:number;
    stop:number;tp1:number;tp2:number;rr1:number;rr2:number;distance:number;risk:number};
  const candidates:Candidate[]=[];
  for(const pivot of lows){
    // Detect distinct swing retests, not repeated lows inside one consolidation.
    const touches=lows.filter(x=>Math.abs(x.price-pivot.price)<=tolerance)
      .sort((a,b)=>a.index-b.index);
    const spaced:Pivot[]=[];
    for(const touch of touches){
      if(!spaced.length||touch.index-spaced[spaced.length-1].index>=7)
        spaced.push(touch);
    }
    if(spaced.length<2)continue;
    const floor=median(spaced.map(x=>x.price));
    if(floor>=report.close||floor<=0)continue;
    const rawLow=Math.min(...spaced.map(x=>x.price))-0.20*atr14;
    const rawHigh=Math.max(...spaced.map(x=>x.price))+0.30*atr14;
    // A close beneath the zone invalidates the observed support thesis.
    // Compare only bars AFTER the earliest confirmed swing in this cluster.
    const afterward=recent.slice(spaced[0].index+1);
    if(afterward.some(x=>x.close<rawLow))continue;
    const zoneLow=alignIdxPrice(rawLow,tick,"DOWN");
    const zoneHigh=alignIdxPrice(rawHigh,tick,"UP");
    const entry=alignIdxPrice(floor+atr14*0.18,tick,"UP");
    const stop=alignIdxPrice(zoneLow-atr14*0.60,tick,"DOWN");
    if(![zoneLow,zoneHigh,entry,stop].every(x=>x>0&&Number.isFinite(x))
      ||!(stop<zoneLow&&zoneLow<=entry&&entry<=zoneHigh&&zoneHigh<report.close))
      continue;
    const distance=(report.close-entry)/report.close*100;
    const risk=entry-stop;
    if(distance<0||distance>8||
      distance>atr14/report.close*350||
      risk/entry>0.08||risk<2*tick)
      continue;
    const resistance=highs.map(x=>x.price)
      .filter(x=>x>=entry+1.5*risk)
      .map(x=>alignIdxPrice(x,tick,"DOWN"))
      .filter(x=>x>entry+1.5*risk-tick)
      .sort((a,b)=>a-b);
    const tp1=resistance[0];
    if(tp1===undefined)continue; // No invented TP1 without a prior swing high.
    const tp2=alignIdxPrice(Math.max(entry+2.5*risk,tp1+tick),tick,"UP");
    const rr1=round((tp1-entry)/risk),rr2=round((tp2-entry)/risk);
    if(!(stop<entry&&entry<tp1&&tp1<tp2)||rr1<1.48||rr2<2.4)
      continue;
    candidates.push({
      support:floor,touches:spaced,zoneLow,zoneHigh,
      entry,stop,tp1,tp2,rr1,rr2,distance,risk,
    });
  }
  if(!candidates.length)
    return reject("Belum ada support kuat dengan ≥2 swing low terkonfirmasi, belum jebol, zona entry di bawah close, dan TP resistance minimal sekitar 1,5R.");
  // Prefer nearest valid independently retested support; favor more touches
  // only when distance to price is similar, avoiding a too-distant low.
  candidates.sort((a,b)=>a.distance-b.distance||
    b.touches.length-a.touches.length||
    b.support-a.support);
  const best=candidates[0];
  base.status="WATCH_PULLBACK";
  base.zoneLow=best.zoneLow;base.zoneHigh=best.zoneHigh;
  base.support=alignIdxPrice(best.support,tick,"DOWN");
  base.touches=best.touches.length;
  base.touchDates=best.touches.map(x=>x.date);
  base.entry=best.entry;base.stopLoss=best.stop;
  base.takeProfit1=best.tp1;base.takeProfit2=best.tp2;
  base.riskPerShare=best.risk;
  base.rewardRisk1=best.rr1;base.rewardRisk2=best.rr2;
  base.distanceFromClosePct=round(best.distance);base.tickSizeIDR=tick;
  base.tp1Source="CONFIRMED_SWING_RESISTANCE";
  base.tp2Source="RISK_MULTIPLE_PROJECTION";
  base.reasons=[
    best.touches.length+" pantulan swing low terkonfirmasi pada "+best.touches.map(x=>x.date).join(", ")+".",
    "Close > EMA20 > EMA50, RSI14 "+round(rsi14)+"; belum ada verifikasi reversal pada sesi berjalan.",
    "Entry berada "+round(best.distance)+"% di bawah penutupan. Stop di bawah zona support dengan buffer ATR.",
    "TP1 berasal dari swing high historis; TP2 adalah proyeksi ≥2,5R, BUKAN resistance terverifikasi.",
    "Level memakai fraksi BEI dari penutupan EOD sebelumnya dan kedaluwarsa pada candle berikutnya.",
  ];
  return base;
}
