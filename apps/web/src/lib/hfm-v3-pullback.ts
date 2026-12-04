/**
 * V3 US Session Trend Pullback — RESEARCH ONLY.
 * Closed HFM XAUUSDc M5/M15/H1/H4 bars; no account data, trading API,
 * prices from EODHD, or fabricated ticks. Historical hypothesis chosen
 * after inspecting 2021-26 data, NOT independently out-of-sample.
 *
 * Times are UTC. Session fixed 14:00 <= candle CLOSE < 20:00 UTC.
 * V3 uses next-bar MARKET fills approximated by BID and per-bar spread,
 * unlike V1's pending-limit fills. Different execution assumptions mean
 * direct V1 vs V3 R comparisons are not apples-to-apples.
 */
import type {HfmHistory,HfmBacktestStats,HfmBacktestReport,
  HfmBacktestTrade,HfmBacktestProgress,HfmHistoryBar} from "./hfm-mt5-backtest.ts";
import type {HfmTimeframe} from "./hfm-mt5-bridge.ts";

export const V3_VARIANT="V3_US_PULLBACK_4R" as const;
const DAY=86400000;
const RMA_PERIOD=14;
const HOURLY=3600000;

type Stream={
  atr:Float64Array; ema20:Float64Array;ema50:Float64Array;ema200:Float64Array;
  rsi:Float64Array;adx:Float64Array;
};
function ewma(data:Float64Array,alpha:number,minimum:number){
  const out=new Float64Array(data.length);
  let prev=0,valid=false;
  for(let i=0;i<data.length;i++){
    if(!Number.isFinite(data[i])){
      out[i]=Number.NaN;continue;
    }
    prev=valid?prev*(1-alpha)+data[i]*alpha:data[i];
    valid=true;out[i]=i>=minimum-1?prev:Number.NaN;
  }
  return out;
}
/** Match 240-candle SMA-initialized EMA200 H4/H1 used by live bridge. */
function trailingWindowEma(closes:Float64Array,period:number){
  const n=closes.length,out=new Float64Array(n).fill(Number.NaN);
  const mult=2/(period+1),back=1-mult;
  for(let i=239;i<n;i++){
    const start=i-239;
    let v=0;
    for(let j=start;j<start+period;j++)v+=closes[j];
    v/=period;
    for(let j=start+period;j<=i;j++)v=closes[j]*mult+v*back;
    out[i]=v;
  }
  return out;
}

function stream(rows:HfmHistoryBar[],frame:HfmTimeframe):Stream{
  const n=rows.length,close=new Float64Array(n),tr=new Float64Array(n),
    gain=new Float64Array(n),loss=new Float64Array(n),
    plusDM=new Float64Array(n),minusDM=new Float64Array(n);
  const step=frame==="H4"||frame==="H1";
  for(let i=0;i<n;i++){
    const b=rows[i],p=rows[i-1];
    close[i]=b.close;
    tr[i]=i===0?b.high-b.low:Math.max(
      b.high-b.low,Math.abs(b.high-p.close),Math.abs(b.low-p.close));
    if(i>0){
      const difference=b.close-p.close;
      gain[i]=Math.max(difference,0);
      loss[i]=Math.max(-difference,0);
      const up=b.high-p.high,down=p.low-b.low;
      plusDM[i]=up>down&&up>0?up:0;
      minusDM[i]=down>up&&down>0?down:0;
    }
  }
  const ema20=ewma(close,2/21,20),ema50=step?
    trailingWindowEma(close,50):ewma(close,2/51,50);
  const ema200=step?trailingWindowEma(close,200):
    ewma(close,2/201,200);
  const atr=ewma(tr,1/RMA_PERIOD,14);
  const gains=ewma(gain,1/RMA_PERIOD,14),
    losses=ewma(loss,1/RMA_PERIOD,14);
  const rsi=new Float64Array(n).fill(Number.NaN);
  for(let i=14;i<n;i++){
    const g=gains[i],l=losses[i];
    rsi[i]=l===0?(g===0?50:100):100-100/(1+g/l);
  }
  const smPlus=ewma(plusDM,1/RMA_PERIOD,14),
    smMinus=ewma(minusDM,1/RMA_PERIOD,14);
  const dx=new Float64Array(n);
  for(let i=0;i<n;i++){
    if(i<13||!Number.isFinite(atr[i])||atr[i]<=0){
      dx[i]=0;continue;
    }
    const plus=100*smPlus[i]/atr[i],
      minus=100*smMinus[i]/atr[i],
      sum=plus+minus;
    dx[i]=sum<=0?0:100*Math.abs(plus-minus)/sum;
  }
  const adx=ewma(dx,1/RMA_PERIOD,28);
  return {atr,ema20,ema50,ema200,rsi,adx};
}

function summarize(trades:HfmBacktestTrade[]):HfmBacktestStats{
  let equity=0,peak=0,maxDrawdownR=0,positive=0,negative=0,
    wins=0,losses=0,breakeven=0;
  for(const t of trades){
    const p=t.pnlR;
    if(p>1e-7){wins++;positive+=p;}
    else if(p< -1e-7){losses++;negative-=p;}
    else breakeven++;
    equity+=p;peak=Math.max(peak,equity);
    maxDrawdownR=Math.max(maxDrawdownR,peak-equity);
  }
  return {
    trades:trades.length,wins,losses,breakeven,
    winRate:trades.length?wins/trades.length:null,
    netR:equity,expectancyR:trades.length?equity/trades.length:null,
    profitFactor:negative>0?positive/negative:null,maxDrawdownR,
  };
}

export type V3ResearchOptions={
  spreadFloorPoints?:34|50|70|100;slippagePrice?:number;
  commissionPrice?:number;
};
/** Bar-level BID open/high/low/close and approximated ASK using spread. */
export function v3ExitBar(
  side:"BUY"|"SELL",bar:HfmHistoryBar,spread:number,
  sl:number,tp:number,slip=0.05,
):{exit:number;exitReason:"STOP"|"TARGET"}|null{
  const buy=side==="BUY";
  const stopped=buy?bar.low<=sl+1e-7:bar.high+spread>=sl-1e-7;
  if(stopped){
    return {exit:buy?Math.min(sl,bar.open)-slip:
      Math.max(sl,bar.open+spread)+slip,exitReason:"STOP"};
  }
  const target=buy?bar.high>=tp-1e-7:bar.low+spread<=tp+1e-7;
  return target?{exit:tp+(buy?-1:1)*slip,exitReason:"TARGET"}:null;
}

export async function runHfmV3ResearchBacktest(
  history:HfmHistory,
  onProgress?:(p:HfmBacktestProgress)=>void,
  options:V3ResearchOptions={},
):Promise<HfmBacktestReport>{
  if(history.broker!=="HFM"||history.symbol!=="XAUUSDc"||
     history.mode!=="LOCAL_READ_ONLY"||!history.brokerVerified)
    throw Error("V3 hanya menerima histori lokal HFM XAUUSDc terverifikasi.");
  const floor=options.spreadFloorPoints??50,
    slip=options.slippagePrice??0.05,fee=options.commissionPrice??0.02;
  if(![34,50,70,100].includes(floor)||!Number.isFinite(slip)||
    !Number.isFinite(fee)||slip<0||slip>3||fee<0||fee>3)
    throw Error("Asumsi biaya V3 tidak valid.");
  const TF=history.timeframes,m5=TF.M5;
  const frames:["M15","H1","H4"]=["M15","H1","H4"];
  const periods:Record<"M15"|"H1"|"H4",number>={
    M15:900000,H1:HOURLY,H4:4*HOURLY,
  };
  const computed={
    M5:stream(m5,"M5"),M15:stream(TF.M15,"M15"),
    H1:stream(TF.H1,"H1"),H4:stream(TF.H4,"H4"),
  };
  const timestamps={} as Record<"M15"|"H1"|"H4",Float64Array>;
  const cursor:Record<"M15"|"H1"|"H4",number>={
    M15:-1,H1:-1,H4:-1,
  };
  for(const tf of frames){
    timestamps[tf]=Float64Array.from(TF[tf],b=>
      Date.parse(b.time)+periods[tf]);
  }
  const trades:HfmBacktestTrade[]=[],waitCounts=new Map<string,number>();
  const wait=(reason:string)=>waitCounts.set(
    reason,(waitCounts.get(reason)??0)+1);
  // 5y analysis fixed a conservative ~6-month burn-in before selecting
  // this strategy. A 120-day sample uses 240 completed H4 bars instead.
  const initialWarmup=Date.parse(history.from)+
    (history.daysRequested>=365?179:0)*DAY;
  let firstEligibleAt:string|null=null,eligible=0,signals=0,filled=0;
  let excluded=0;
  let nextEligible=0;
  const actualLastDate=Date.parse(history.to);
  const limits=history.specification;
  const spreadFor=(bar:HfmHistoryBar)=>Math.max(bar.spreadPoints,floor)*limits.point;
  for(let i=0;i<m5.length-1;i++){
    const bar=m5[i],closeTime=Date.parse(bar.time)+300000;
    for(const tf of frames){
      const ts=timestamps[tf];
      while(cursor[tf]+1<ts.length&&ts[cursor[tf]+1]<=closeTime)
        cursor[tf]++;
    }
    if(i%8192===0){
      onProgress?.({processed:i+1,total:m5.length,signals,trades:trades.length});
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
    if(closeTime<initialWarmup||i<240||cursor.H4<239||
       cursor.H1<239||cursor.M15<239)continue;
    // Do not enter on a time or price inferred from an unfinished bar.
    if(firstEligibleAt===null)firstEligibleAt=new Date(closeTime).toISOString();
    if(i<nextEligible)continue;
    // Session filter was selected after reviewing this dataset; not an
    // independently validated strategy and must remain RESEARCH_ONLY.
    const utcHour=new Date(closeTime).getUTCHours();
    if(utcHour<14||utcHour>=20)continue;
    eligible++;
    const h1=TF.H1[cursor.H1],h4=TF.H4[cursor.H4],
      m15=TF.M15[cursor.M15];
    const indH1=computed.H1,indH4=computed.H4,
      indM15=computed.M15,indM5=computed.M5;
    const h1Idx=cursor.H1,h4Idx=cursor.H4,m15Idx=cursor.M15;
    const adx=indH1.adx[h1Idx];
    const longTrend=h4.close>indH4.ema200[h4Idx]&&
      indH4.ema50[h4Idx]>indH4.ema200[h4Idx]&&
      h1.close>indH1.ema200[h1Idx]&&
      indH1.ema50[h1Idx]>indH1.ema200[h1Idx]&&adx>=18;
    const shortTrend=h4.close<indH4.ema200[h4Idx]&&
      indH4.ema50[h4Idx]<indH4.ema200[h4Idx]&&
      h1.close<indH1.ema200[h1Idx]&&
      indH1.ema50[h1Idx]<indH1.ema200[h1Idx]&&adx>=18;
    if(!longTrend&&!shortTrend){wait("H4/H1 EMA50/200 atau ADX14 H1 belum memenuhi syarat V3.");continue;}
    const atr15=indM15.atr[m15Idx],atr5=indM5.atr[i],
      rsi15=indM15.rsi[m15Idx],spread=spreadFor(bar);
    if(!Number.isFinite(atr15)||!Number.isFinite(atr5)||
       atr15<=1.5||atr15>=150||spread>.08*atr15){
      wait("Volatilitas M15/spread V3 tidak memenuhi syarat.");
      continue;
    }
    let lowest=Infinity,highest=-Infinity;
    for(let j=Math.max(0,m15Idx-2);j<=m15Idx;j++){
      lowest=Math.min(lowest,TF.M15[j].low);
      highest=Math.max(highest,TF.M15[j].high);
    }
    const bullPull=lowest<=indM15.ema20[m15Idx]&&
      m15.close>indM15.ema20[m15Idx]&&
      m15.close>indM15.ema50[m15Idx]&&rsi15>46&&rsi15<65;
    const bearPull=highest>=indM15.ema20[m15Idx]&&
      m15.close<indM15.ema20[m15Idx]&&
      m15.close<indM15.ema50[m15Idx]&&rsi15<54&&rsi15>35;
    const prev=m5[i-1],body=Math.abs(bar.close-bar.open);
    const bullM5=bar.close>bar.open&&bar.close>indM5.ema20[i]&&
      bar.close>prev.high&&body>=.3*atr5;
    const bearM5=bar.close<bar.open&&bar.close<indM5.ema20[i]&&
      bar.close<prev.low&&body>=.3*atr5;
    const bull=longTrend&&bullPull&&bullM5;
    const bear=shortTrend&&bearPull&&bearM5;
    if(!bull&&!bear){wait("Belum ada retest EMA20 M15 dan konfirmasi body/break M5 searah.");continue;}
    const next=m5[i+1],nextSpread=spreadFor(next);
    const side:"BUY"|"SELL"=bull?"BUY":"SELL";
    const direction=bull?1:-1;
    const entry=next.open+(bull?nextSpread:0);
    if(Math.abs(entry-bar.close)>1.3*atr5){
      excluded++;wait("Gap harga pada candle M5 berikutnya terlalu besar.");
      continue;
    }
    let swingLow=Infinity,swingHigh=-Infinity;
    for(let j=i-7;j<=i;j++){
      swingLow=Math.min(swingLow,m5[j].low);
      swingHigh=Math.max(swingHigh,m5[j].high);
    }
    const sl=bull?Math.min(swingLow-.1*atr5,entry-1.2*atr5):
      Math.max(swingHigh+.1*atr5,entry+1.2*atr5);
    const risk=(entry-sl)*direction;
    if(!Number.isFinite(risk)||risk<.8*atr5||risk>3*atr5||
      risk<Math.max(limits.minimumStopDistancePrice,nextSpread*2)){
      wait("Jarak SL V3 tidak sesuai ATR atau batas broker.");continue;
    }
    const tp=entry+direction*4*risk;
    signals++;filled++; // market-next-M5, not pending limit
    let exit=Number.NaN,exitReason:HfmBacktestTrade["exitReason"]="TIME_STOP";
    let exitBar=i+1;
    const last=Math.min(i+1+72,m5.length-1);
    for(let j=i+1;j<=last;j++){
      exitBar=j;
      const found=v3ExitBar(side,m5[j],spreadFor(m5[j]),sl,tp,slip);
      if(found){exit=found.exit;exitReason=found.exitReason;break;}
    }
    if(!Number.isFinite(exit)){
      const lastBar=m5[exitBar],sp=spreadFor(lastBar);
      exit=lastBar.close+(bull?0:sp)-direction*slip;
    }
    const pnlPrice=direction*(exit-entry)-fee,pnlR=pnlPrice/risk;
    if(Number.isFinite(pnlR)&&Number.isFinite(exit)){
      trades.push({
        side,signaledAt:new Date(closeTime).toISOString(),
        entryAt:next.time,exitAt:m5[exitBar].time,
        entry,stopLoss:sl,takeProfit:tp,exit,
        exitReason,pnlPrice,pnlR,holdingBars:exitBar-i,
      });
    }
    // The signal engine remains flat until this simulated position closes.
    nextEligible=exitBar+1;

  }
  const start=Date.parse(history.from),end=actualLastDate,
    eligibleStart=firstEligibleAt?Date.parse(firstEligibleAt):end,
    split=eligibleStart+.7*(end-eligibleStart);
  const first=trades.filter(t=>Date.parse(t.entryAt)<split),
    last=trades.filter(t=>Date.parse(t.entryAt)>=split);
  const trailing=trades.filter(t=>Date.parse(t.entryAt)>=end-365*DAY);
  const years:Array<{start:string;end:string;stats:HfmBacktestStats}>=[];
  let windowEnd=end;
  for(let y=0;y<5&&windowEnd>start;y++){
    const windowStart=y===4?start:Math.max(start,windowEnd-365*DAY);
    years.unshift({
      start:new Date(windowStart).toISOString(),
      end:new Date(windowEnd).toISOString(),
      stats:summarize(trades.filter(t=>Date.parse(t.entryAt)>=windowStart&&
        Date.parse(t.entryAt)<windowEnd)),
    });
    windowEnd=windowStart;
  }
  const full=["M5","M15","H1","H4"].every(tf=>{
    const b=TF[tf as HfmTimeframe];
    return Date.parse(b[0].time)-start<=14*DAY&&
      end-Date.parse(b.at(-1)!.time)<=7*DAY;
  });
  const observed=new Date(Math.max(...(["M5","M15","H1","H4"] as HfmTimeframe[])
    .map(tf=>Date.parse(TF[tf][0].time)))).toISOString();
  onProgress?.({processed:m5.length,total:m5.length,
    signals,trades:trades.length});
  return {
    engine:"HFM_V3_US_PULLBACK_CLOSED_BAR_V1",symbol:"XAUUSDc",
    researchVariant:V3_VARIANT,releaseStatus:"RESEARCH_ONLY",
    source:"LOCAL_HFM_MT5_HISTORICAL_OHLC",isTickAccurate:false,
    start:history.from,end:history.to,daysRequested:history.daysRequested,
    barsM5:m5.length,observedCoverageStart:observed,
    fullRequestedPeriodAvailable:full,firstEligibleAt,
    chronologicalSplitAt:firstEligibleAt?
      new Date(split).toISOString():null,
    last12Months:summarize(trailing),annualWindows:years,
    signals,filled,expired:0,pendingAtEnd:0,openAtEnd:0,
    checkedClosedBars:eligible,spreadFloorPoints:floor,
    slippagePrice:slip,commissionPrice:fee,limitExpiryBars:0,maxHoldBars:72,
    chronologicalSplit:0.7,
    all:summarize(trades),first70Pct:summarize(first),
    last30Pct:summarize(last),trades,
    topWaitReasons:[...waitCounts.entries()].sort((a,b)=>b[1]-a[1])
      .slice(0,8).map(([reason,count])=>({reason,count})),
    warnings:[
      ...history.warnings,
      "V3 berbeda dari V1: entry MARKET pada open M5 berikutnya; V1 memakai pending LIMIT. Hasil tidak sepenuhnya sebanding.",
      "Strategi dan sesi 14:00–20:00 UTC dipilih setelah memeriksa data 2021–26. IN-SAMPLE / SELECTION BIAS: belum ada validasi prospektif independen.",
      "TP 4R, SL minimal 1,2 ATR14 M5/struktur 8 candle, timeout 72 M5, tanpa overlap.",
      "Semua candle sudah tertutup saat sinyal; ASK direkonstruksi dari bar spread MT5, bukan rekaman tick asli.",
      "Jika SL dan TP dalam bar yang sama, model memilih SL. Gap negatif dieksekusi di harga open yang lebih buruk.",
      "Perhitungan tidak mencakup berita CPI/NFP/PPI/FOMC, swaps, antrean eksekusi, dan slippage masuk pasar.",
      "JANGAN mengaktifkan V3 untuk live; uji tick Bid/Ask, kalender berita, forward demo, biaya dan sampel baru.",
      ...(excluded>0?["Sinyal ditolak karena gap pembukaan >1,3 ATR: "+excluded]:[]),
    ],
  };
}
