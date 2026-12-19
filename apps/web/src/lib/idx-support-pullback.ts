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
  method:"RETEST_CLUSTER"|"SWING_EMA20_CONFLUENCE"|"NONE";
  rejectionStage:"DATA"|"TREND"|"VOLATILITY"|"LIQUIDITY"|"SUPPORT"|"RISK"|"NONE";
  observedSupport:{low:number;high:number;anchor:number;date:string;
    distancePercent:number;type:"CONFIRMED_SWING_LOW";evidence:string}|null;
  symbol:string;asOf:string;referenceClose:number;
  zoneLow:number|null;zoneHigh:number|null;
  support:number|null;touches:number;touchDates:string[];
  entry:number|null;stopLoss:number|null;takeProfit1:number|null;takeProfit2:number|null;
  riskPerShare:number|null;rewardRisk1:number|null;rewardRisk2:number|null;
  distanceFromClosePct:number|null;tickSizeIDR:number|null;
  tp1Source:"CONFIRMED_SWING_RESISTANCE"|"RISK_MULTIPLE_PROJECTION"|"NONE";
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
    method:"NONE",rejectionStage:"NONE",observedSupport:null,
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
    base.status="BLOCKED";base.rejectionStage="DATA";base.vetoes.push(message);return base;
  };
  const reject=(stage:IdxSupportPullbackPlan["rejectionStage"],message:string)=>{
    base.rejectionStage=stage;base.reasons.push(message);return base;
  };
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
  const tick=idxTickPolicy(report.close).tickSizeIDR;
  const recent=bars.slice(-100);
  const lows=pivots(recent,"LOW"),highs=pivots(recent,"HIGH");
  const tolerance=Math.max(atr14*0.75,report.close*0.008,2*tick);
  // Diagnosis is independent of order eligibility: a legitimate observed
  // swing can exist even when RSI, volume, or target RR veto a trade.
  // Require two bars on EACH side of pivot and a later close above its low.
  const watched=lows.filter(p=>{
    const after=recent.slice(p.index+1);
    const lowFloor=p.price-0.30*atr14;
    const zoneHigh=alignIdxPrice(p.price+0.40*atr14,tick,"UP");
    return p.index>=recent.length-60&&p.price<report.close&&
      zoneHigh<report.close&&after.length>=2&&
      after.every(b=>b.close>=lowFloor)&&
      (report.close-zoneHigh)/report.close<=0.12&&
      after.some(b=>b.close>=p.price+0.65*atr14);
  }).sort((a,b)=>b.price-a.price||b.index-a.index);
  if(watched.length){
    const p=watched[0];
    const low=alignIdxPrice(p.price-0.20*atr14,tick,"DOWN");
    const high=alignIdxPrice(p.price+0.40*atr14,tick,"UP");
    if(low>0&&high<report.close&&low<=high){
      base.observedSupport={
        low,high,anchor:alignIdxPrice(p.price,tick,"DOWN"),
        date:p.date,type:"CONFIRMED_SWING_LOW",
        distancePercent:round((report.close-high)/report.close*100),
        evidence:"Swing low "+p.date+" dikonfirmasi dua candle kanan/kiri dan belum ditembus close sesudahnya. Satu pivot BUKAN dua pantulan atau izin entry.",
      };
    }
  }
  if(report.trend!=="UP"||!(report.close>ema20&&ema20>ema50)||
    rsi14<45||rsi14>75)
    return reject("TREND","Struktur harga belum UP yang sehat: butuh close > EMA20 > EMA50 dan RSI14 45–75. Support historis mungkin ada, tetapi bukan sinyal BUY.");
  if(atr14/report.close>0.08)
    return reject("VOLATILITY","ATR14 melebihi 8% harga; volatilitas terlalu tinggi untuk setup default.");
  if(report.relativeVolume20===null||report.relativeVolume20<0.6||
    report.averageVolume20===null||
    report.averageVolume20*report.close<100_000_000)
    return reject("LIQUIDITY","Bukti partisipasi/likuiditas kurang: RVOL20 ≥0,60× dan nilai transaksi perkiraan ≥Rp100 juta/sesi diperlukan.");
  type Candidate={support:number;touches:Pivot[];method:IdxSupportPullbackPlan["method"];
    zoneLow:number;zoneHigh:number;entry:number;stop:number;
    nearbyCeiling:boolean;
    tp1:number;tp2:number;tp1Source:IdxSupportPullbackPlan["tp1Source"];
    rr1:number;rr2:number;distance:number;risk:number};
  const candidates:Candidate[]=[];
  let groupsSeen=0,broken=0,riskFailures=0;
  for(const pivot of lows){
    const touches=lows.filter(x=>Math.abs(x.price-pivot.price)<=tolerance)
      .sort((a,b)=>a.index-b.index);
    const spaced:Pivot[]=[];
    for(const touch of touches){
      if(!spaced.length||touch.index-spaced[spaced.length-1].index>=7)
        spaced.push(touch);
    }
    // Alternative to two identical retests: ONE recently confirmed swing low
    // whose price also meets a rising EMA20 (independent confluence). Require
    // a clear subsequent rebound and a recent pivot to avoid dead supports.
    const multi=spaced.length>=2;
    const eligibleTouches=multi?spaced:[pivot];
    const method:IdxSupportPullbackPlan["method"]=multi?"RETEST_CLUSTER":"SWING_EMA20_CONFLUENCE";
    if(!multi){
      // EMA20 at the pivot's date, not at the current close.
      const pivotInFull=bars.length-recent.length+pivot.index;
      const emaAtPivot=calculateIndicators(bars.slice(0,pivotInFull+1)).ema20;
      const emaDistance=emaAtPivot===null?Infinity:Math.abs(pivot.price-emaAtPivot);
      const after=recent.slice(pivot.index+1);
      if(pivot.index<recent.length-34||
        emaDistance>Math.max(atr14*1.15,report.close*0.012)||
        !after.some(x=>x.close>=pivot.price+atr14*0.9))
        continue;
    }
    groupsSeen++;
    const floor=median(eligibleTouches.map(x=>x.price));
    if(floor>=report.close||floor<=0)continue;
    const rawLow=Math.min(...eligibleTouches.map(x=>x.price))-0.20*atr14;
    const rawHigh=Math.max(...eligibleTouches.map(x=>x.price))+0.30*atr14;
    // A later CLOSE below the support floor invalidates the setup, even if
    // a wick briefly traded under it. Historical pivots remain descriptive.
    const afterward=recent.slice(eligibleTouches[0].index+1);
    if(afterward.some(x=>x.close<rawLow)){broken++;continue;}
    const zoneLow=alignIdxPrice(rawLow,tick,"DOWN");
    const zoneHigh=alignIdxPrice(rawHigh,tick,"UP");
    const entry=alignIdxPrice(floor+atr14*0.18,tick,"UP");
    const stop=alignIdxPrice(zoneLow-atr14*0.60,tick,"DOWN");
    if(![zoneLow,zoneHigh,entry,stop].every(x=>x>0&&Number.isFinite(x))||
      !(stop<zoneLow&&zoneLow<=entry&&entry<=zoneHigh&&zoneHigh<report.close)){
      riskFailures++;continue;
    }
    const distance=(report.close-entry)/report.close*100;
    const risk=entry-stop;
    if(distance<0||distance>8||
      distance>atr14/report.close*350||
      risk/entry>0.08||risk<2*tick){
      riskFailures++;continue;
    }
    const highsAbove=highs.map(x=>alignIdxPrice(x.price,tick,"DOWN"))
      .filter(x=>x>entry).sort((a,b)=>a-b);
    // A historical swing-high inside 1R is a caution, NOT an automatic veto:
    // many rising, oscillating stocks have intermediate resistance. We expose
    // this explicitly and never mislabel a projected TP as verified resistance.
    const nearbyCeiling=highsAbove.length>0&&highsAbove[0]-entry<risk*1.0;
    const verified=highsAbove.find(x=>(x-entry)/risk>=1.48);
    const tp1Source:IdxSupportPullbackPlan["tp1Source"]=verified===undefined?
      "RISK_MULTIPLE_PROJECTION":"CONFIRMED_SWING_RESISTANCE";
    const tp1=verified??alignIdxPrice(entry+1.6*risk,tick,"UP");
    // Projection is clearly named; it is NOT a verified resistance.
    const tp2=alignIdxPrice(Math.max(entry+2.5*risk,tp1+tick),tick,"UP");
    const rr1=round((tp1-entry)/risk),rr2=round((tp2-entry)/risk);
    if(!(stop<entry&&entry<tp1&&tp1<tp2)||rr1<1.48||rr2<2.4){
      riskFailures++;continue;
    }
    candidates.push({
      support:floor,touches:eligibleTouches,method,
      zoneLow,zoneHigh,entry,stop,nearbyCeiling,tp1,tp2,tp1Source,rr1,rr2,distance,risk,
    });
  }
  if(!candidates.length){
    const explanation=groupsSeen===0?
      "Tidak ditemukan dua pantulan support yang independen ATAU swing low terbaru yang bertemu EMA20. Support satu pivot tetap ditampilkan sebagai area pantau, bukan entry.":
      riskFailures>0?
          "Area support ditemukan, tetapi jarak ke entry, lebar stop atau zona fraksi harga membuat risiko tidak layak.":
          broken>0?
            "Support sebelumnya sudah ditembus penutupan setelah terbentuk; tidak layak menjadi entry.":
            "Ada pola support, tetapi belum memenuhi seluruh syarat risiko dan konfirmasi.";
    return reject(groupsSeen===0?"SUPPORT":"RISK",explanation);
  }
  // Prefer nearest valid independently retested support; favor more touches
  // only when distance to price is similar, avoiding a too-distant low.
  candidates.sort((a,b)=>a.distance-b.distance||
    b.touches.length-a.touches.length||
    b.support-a.support);
  const best=candidates[0];
  base.status="WATCH_PULLBACK";
  base.method=best.method;
  base.zoneLow=best.zoneLow;base.zoneHigh=best.zoneHigh;
  base.support=alignIdxPrice(best.support,tick,"DOWN");
  base.touches=best.touches.length;
  base.touchDates=best.touches.map(x=>x.date);
  base.entry=best.entry;base.stopLoss=best.stop;
  base.takeProfit1=best.tp1;base.takeProfit2=best.tp2;
  base.riskPerShare=best.risk;
  base.rewardRisk1=best.rr1;base.rewardRisk2=best.rr2;
  base.distanceFromClosePct=round(best.distance);base.tickSizeIDR=tick;
  base.tp1Source=best.tp1Source;
  base.tp2Source="RISK_MULTIPLE_PROJECTION";
  base.reasons=[
    (best.method==="RETEST_CLUSTER"?
      best.touches.length+" swing low terkonfirmasi berdekatan pada ":
      "Satu swing low terkonfirmasi dengan konfluensi EMA20 pada ")+
      best.touches.map(x=>x.date).join(", ")+".",
    "Close > EMA20 > EMA50, RSI14 "+round(rsi14)+"; belum ada verifikasi reversal pada sesi berjalan.",
    "Entry berada "+round(best.distance)+"% di bawah penutupan. Stop di bawah zona support dengan buffer ATR.",
    (best.tp1Source==="CONFIRMED_SWING_RESISTANCE"?
      "TP1 di swing resistance terkonfirmasi; TP2 proyeksi minimal 2,5R.":
      "TP1 1,6R dan TP2 minimal 2,5R PROYEKSI risiko, BUKAN resistance terverifikasi. Periksa hambatan harga di broker."),
    "Level memakai fraksi BEI dari penutupan EOD sebelumnya dan kedaluwarsa pada candle berikutnya.",
    ...(best.nearbyCeiling?[
      "WASPADA: ada swing resistance historis kurang dari 1R di atas entry. TP proyeksi tidak menjamin harga menembus resistance ini."
    ]:[]),
  ];
  return base;
}
