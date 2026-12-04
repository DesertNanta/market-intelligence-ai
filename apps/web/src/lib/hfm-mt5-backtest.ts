/**
 * Read-only HFM XAUUSDc broker-candle historical simulator.
 * This is NOT MT5 tick-accurate Strategy Tester or a verified live edge.
 * All decision inputs are <= signal candle close, with orders eligible from
 * the NEXT M5 bar onward. Limit fill, spreads and OHLC paths are approximated.
 */
import {
  inspectHfmMt5Snapshot,
  HFM_MT5_TIMEFRAMES,
  type HfmMt5Bar,type HfmMt5Snapshot,type HfmTimeframe,
} from "./hfm-mt5-bridge.ts";
import {evaluateHfmTechnicalSetup,hfmEmaTrend,type HfmTechnicalSignal,type HfmResearchVariant} from "./hfm-mt5-technical.ts";

export type HfmHistoryBar=HfmMt5Bar&{spreadPoints:number};
export type HfmHistory={
  version:"HFM_MT5_HISTORY_V1";broker:"HFM";platform:"MT5";
  symbol:"XAUUSDc";mode:"LOCAL_READ_ONLY";status:"HISTORICAL_ONLY";
  brokerVerified:true;generatedAt:string;daysRequested:number;
  periodYears?:1|3|5;
  from:string;to:string;specification:NonNullable<HfmMt5Snapshot["specification"]>;
  timeframes:Record<HfmTimeframe,HfmHistoryBar[]>;warnings:string[];
};
export type HfmBacktestTrade={
  side:"BUY"|"SELL";signaledAt:string;entryAt:string;exitAt:string;
  entry:number;stopLoss:number;takeProfit:number;exit:number;
  exitReason:"STOP"|"TARGET"|"TIME_STOP";
  pnlPrice:number;pnlR:number;holdingBars:number;
};
export type HfmBacktestStats={
  trades:number;wins:number;losses:number;breakeven:number;
  winRate:number|null;netR:number;expectancyR:number|null;
  profitFactor:number|null;maxDrawdownR:number;
};
export type HfmBacktestReport={
  engine:"HFM_MTF_CLOSED_BAR_V1"|"HFM_V3_US_PULLBACK_CLOSED_BAR_V1";symbol:"XAUUSDc";
  researchVariant:HfmResearchVariant|"V3_US_PULLBACK_4R";
  releaseStatus:"RESEARCH_ONLY";
  source:"LOCAL_HFM_MT5_HISTORICAL_OHLC";isTickAccurate:false;
  start:string;end:string;daysRequested:number;barsM5:number;
  observedCoverageStart:string;fullRequestedPeriodAvailable:boolean;
  last12Months:HfmBacktestStats;
  annualWindows:Array<{start:string;end:string;stats:HfmBacktestStats}>;
  firstEligibleAt:string|null;chronologicalSplitAt:string|null;
  signals:number;filled:number;expired:number;
  pendingAtEnd:number;openAtEnd:number;checkedClosedBars:number;
  spreadFloorPoints:number;slippagePrice:number;commissionPrice:number;
  limitExpiryBars:number;maxHoldBars:number;chronologicalSplit:0.7;
  all:HfmBacktestStats;first70Pct:HfmBacktestStats;last30Pct:HfmBacktestStats;
  trades:HfmBacktestTrade[];warnings:string[];
  topWaitReasons:Array<{reason:string;count:number}>;
};
export type HfmBacktestProgress={processed:number;total:number;signals:number;trades:number};

const isRecord=(x:unknown):x is Record<string,unknown>=>
  typeof x==="object"&&x!==null&&!Array.isArray(x);
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const positive=(x:unknown):x is number=>finite(x)&&x>0;
const iso=(x:unknown):x is string=>
  typeof x==="string"&&x.length<=35&&Number.isFinite(Date.parse(x));
const validBar=(b:unknown):b is HfmHistoryBar=>{
  if(!isRecord(b))return false;
  return iso(b.time)&&positive(b.open)&&positive(b.high)&&
    positive(b.low)&&positive(b.close)&&
    finite(b.tickVolume)&&Number.isSafeInteger(b.tickVolume)&&b.tickVolume>=0&&
    finite(b.spreadPoints)&&Number.isSafeInteger(b.spreadPoints)&&b.spreadPoints>=0&&
    b.high>=Math.max(b.open,b.close,b.low)&&
    b.low<=Math.min(b.open,b.close);
};

export function parseHfmHistory(payload:unknown):HfmHistory{
  if(!isRecord(payload)||payload.version!=="HFM_MT5_HISTORY_V1"||
     payload.broker!=="HFM"||payload.platform!=="MT5"||
     payload.symbol!=="XAUUSDc"||payload.mode!=="LOCAL_READ_ONLY"||
     payload.status!=="HISTORICAL_ONLY"||payload.brokerVerified!==true||
     !Number.isInteger(payload.daysRequested)||
     !finite(payload.daysRequested)||payload.daysRequested<120||
     payload.daysRequested>1850||
     (payload.daysRequested!==120&&
       ![1,3,5].includes(payload.periodYears as number))||
     !iso(payload.from)||!iso(payload.to)||
     !iso(payload.generatedAt)||!isRecord(payload.specification)||
     !isRecord(payload.timeframes)){
    throw Error("Riwayat bukan data HFM XAUUSDc lokal yang dapat diverifikasi.");
  }
  const spec=payload.specification;
  if(!finite(spec.digits)||!Number.isInteger(spec.digits)||spec.digits<0||
     spec.digits>10||!positive(spec.point)||!positive(spec.tickSize)||
     !positive(spec.contractSizePerLot)||!positive(spec.volumeMin)||
     !positive(spec.volumeStep)||!finite(spec.stopsLevelPoints)||
     !Number.isInteger(spec.stopsLevelPoints)||spec.stopsLevelPoints<0||
     !finite(spec.minimumStopDistancePrice)||spec.minimumStopDistancePrice<0||
     Math.abs(spec.minimumStopDistancePrice-
       spec.stopsLevelPoints*spec.point)>1e-5){
    throw Error("Spesifikasi kontrak historis dari MT5 tidak valid.");
  }
  const first=Date.parse(payload.from),end=Date.parse(payload.to);
  if(end<=first||end-first>(payload.daysRequested+2)*86400000||
     end-first<(payload.daysRequested-3)*86400000)
    throw Error("Rentang tanggal histori tidak wajar.");
  const limits:Record<HfmTimeframe,number>={
    M5:600000,M15:200000,H1:60000,H4:15000,
  };
  const minimum:Record<HfmTimeframe,number>={
    M5:3500,M15:1000,H1:300,H4:230,
  };
  const timeframes={} as Record<HfmTimeframe,HfmHistoryBar[]>;
  for(const tf of Object.keys(HFM_MT5_TIMEFRAMES) as HfmTimeframe[]){
    const rows=payload.timeframes[tf];
    if(!Array.isArray(rows)||rows.length<minimum[tf]||rows.length>limits[tf])
      throw Error(tf+" belum memiliki histori HFM yang cukup.");
    let prev=0;
    const array:HfmHistoryBar[]=[];
    for(const r of rows){
      if(!validBar(r))throw Error(tf+" memiliki OHLC atau spread yang tidak valid.");
      const when=Date.parse(r.time);
      if(when<=prev||when<first-60000||
         when+HFM_MT5_TIMEFRAMES[tf]*1000>end+30000){
        throw Error(tf+" memuat candle duplikat, tidak terurut atau dari masa depan.");
      }
      prev=when;
      array.push({
        time:r.time,open:r.open,high:r.high,low:r.low,close:r.close,
        tickVolume:r.tickVolume,spreadPoints:r.spreadPoints,
      });
    }
    timeframes[tf]=array;
  }
  return {
    version:"HFM_MT5_HISTORY_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",status:"HISTORICAL_ONLY",
    brokerVerified:true,generatedAt:payload.generatedAt,
    daysRequested:payload.daysRequested,
    periodYears:payload.daysRequested===120?undefined:
      payload.periodYears as 1|3|5,
    from:payload.from,to:payload.to,
    specification:{
      digits:spec.digits,point:spec.point,tickSize:spec.tickSize,
      stopsLevelPoints:spec.stopsLevelPoints,
      minimumStopDistancePrice:spec.minimumStopDistancePrice,
      contractSizePerLot:spec.contractSizePerLot,
      volumeMin:spec.volumeMin,volumeStep:spec.volumeStep,
    },timeframes,warnings:Array.isArray(payload.warnings)
      ?payload.warnings.filter((v):v is string=>typeof v==="string").slice(0,8):[],
  };
}

export type HfmExecutionPlan={
  side:"BUY"|"SELL";orderType:"BUY_LIMIT"|"SELL_LIMIT";
  entry:number;stopLoss:number;takeProfit:number;signaledAt:string;
};
type Pending={plan:HfmExecutionPlan;placedBar:number};
type Open={plan:HfmExecutionPlan;entryBar:number;entryAt:string};
const epsilon=1e-7;

/** Bid OHLC from MT5. Ask OHLC approximated from recorded M5 spread+floor. */
function spreadPrice(bar:HfmHistoryBar,point:number,floorPoints:number){
  return Math.max(bar.spreadPoints,floorPoints)*point;
}
export function historicalLimitTouched(
  plan:HfmExecutionPlan,bar:HfmHistoryBar,spread:number,
):boolean{
  return plan.side==="BUY"
    ?bar.low+spread<=plan.entry+epsilon
    :bar.high>=plan.entry-epsilon;
}

/** Worst-case if TP/SL hit in the same M5 bar: stop loss wins. */
export function historicalBarExit(
  plan:HfmExecutionPlan,bar:HfmHistoryBar,spread:number,
  slippagePrice=0.05,allowTarget=true,
):{exit:number;reason:"STOP"|"TARGET"}|null{
  const long=plan.side==="BUY";
  const stopHit=long?bar.low<=plan.stopLoss+epsilon:
    bar.high+spread>=plan.stopLoss-epsilon;
  if(stopHit){
    const stop=long?Math.min(plan.stopLoss,bar.open):
      Math.max(plan.stopLoss,bar.open+spread);
    return {exit:stop+(long?-1:1)*slippagePrice,reason:"STOP"};
  }
  const targetHit=allowTarget&&(long?
    bar.high>=plan.takeProfit-epsilon:
    bar.low+spread<=plan.takeProfit+epsilon);
  if(targetHit)
    return {exit:plan.takeProfit+(long?-1:1)*slippagePrice,reason:"TARGET"};
  return null;
}

function summarize(trades:HfmBacktestTrade[]):HfmBacktestStats{
  let wins=0,losses=0,breakeven=0,positiveR=0,negativeR=0;
  let equity=0,peak=0,maxDrawdownR=0;
  for(const t of trades){
    if(t.pnlR>epsilon){wins++;positiveR+=t.pnlR;}
    else if(t.pnlR< -epsilon){losses++;negativeR-=t.pnlR;}
    else breakeven++;
    equity+=t.pnlR;peak=Math.max(peak,equity);
    maxDrawdownR=Math.max(maxDrawdownR,peak-equity);
  }
  return {
    trades:trades.length,wins,losses,breakeven,
    winRate:trades.length?wins/trades.length:null,
    netR:equity,expectancyR:trades.length?equity/trades.length:null,
    profitFactor:negativeR>0?positiveR/negativeR:null,
    maxDrawdownR,
  };
}

export type HfmBacktestOptions={
  spreadFloorPoints?:number;slippagePrice?:number;
  commissionPrice?:number;limitExpiryBars?:number;maxHoldBars?:number;
  /** Only for QC: reproduce the unoptimized reference signal path. */
  disableTrendPrefilter?:boolean;
  /** Historical research only; live Gold panel does not select this option. */
  researchVariant?:HfmResearchVariant;
};

/**
 * The historical test uses *the exact same MTF signal function* as the live
 * read-only research pane. No training/parameter optimization. This backtest
 * is a close-of-bar simulation, not tick-exact. The last 30% is a chronological
 * holdout view (not an independently optimized walk-forward validation).
 */
export async function runHfmHistoricalBacktest(
  history:HfmHistory,
  onProgress?:(progress:HfmBacktestProgress)=>void,
  options:HfmBacktestOptions={},
):Promise<HfmBacktestReport>{
  const variant=options.researchVariant??"BASELINE";
  if(!["BASELINE","BODY_CONFIRM_0_3","TARGET_2R"].includes(variant))
    throw Error("Varian riset backtest tidak valid.");
  const floor=options.spreadFloorPoints??50;
  const slip=options.slippagePrice??0.05;
  const fee=options.commissionPrice??0.02;
  const expiry=options.limitExpiryBars??6;
  const hold=options.maxHoldBars??96;
  if(!Number.isInteger(floor)||floor<0||floor>300||
     !Number.isFinite(slip)||slip<0||slip>3||
     !Number.isFinite(fee)||fee<0||fee>3||
     !Number.isInteger(expiry)||expiry<1||expiry>48||
     !Number.isInteger(hold)||hold<1||hold>1000)
    throw Error("Asumsi biaya / risiko backtest tidak valid.");
  const m5=history.timeframes.M5;
  const cursors:Record<HfmTimeframe,number>={M5:0,M15:0,H1:0,H4:0};
  const stamps=Object.fromEntries(
    (Object.keys(HFM_MT5_TIMEFRAMES) as HfmTimeframe[]).map(tf=>[
      tf,history.timeframes[tf].map(r=>Date.parse(r.time)+
        HFM_MT5_TIMEFRAMES[tf]*1000),
    ])) as Record<HfmTimeframe,number[]>;
  let pending:Pending|null=null,open:Open|null=null;
  let signals=0,filled=0,expired=0,checked=0;
  let firstEligibleAt:string|null=null;
  const waitReasons=new Map<string,number>();
  const noteWait=(reason:string)=>waitReasons.set(reason,(waitReasons.get(reason)??0)+1);
  const trades:HfmBacktestTrade[]=[];
  function complete(
    current:Open,exitAt:string,exit:number,
    reason:HfmBacktestTrade["exitReason"],barIndex:number,
  ){
    const plan=current.plan;
    const risk=Math.abs(plan.entry-plan.stopLoss);
    const direction=plan.side==="BUY"?1:-1;
    // Mark cost assumptions explicitly in price units per unit of Gold.
    const pnlPrice=direction*(exit-plan.entry)-fee;
    const trade:HfmBacktestTrade={
      side:plan.side,signaledAt:plan.signaledAt,
      entryAt:current.entryAt,exitAt,
      entry:plan.entry,stopLoss:plan.stopLoss,takeProfit:plan.takeProfit,
      exit,exitReason:reason,pnlPrice,pnlR:pnlPrice/risk,
      holdingBars:barIndex-current.entryBar+1,
    };
    if(risk>0&&Number.isFinite(trade.pnlR))trades.push(trade);
  }

  const tfs=Object.keys(HFM_MT5_TIMEFRAMES) as HfmTimeframe[];
  const trendCache:Record<"H4"|"H1",{
    cursor:number;trend:"BULLISH"|"BEARISH"|"NEUTRAL";
  }>={H4:{cursor:-1,trend:"NEUTRAL"},H1:{cursor:-1,trend:"NEUTRAL"}};
  for(let i=0;i<m5.length;i++){
    const bar=m5[i];
    const closeTime=Date.parse(bar.time)+300_000;
    for(const tf of tfs){
      while(cursors[tf]<stamps[tf].length&&
        stamps[tf][cursors[tf]]<=closeTime)
        cursors[tf]++;
    }
    const spread=spreadPrice(bar,history.specification.point,floor);
    if(open){
      const exit=historicalBarExit(open.plan,bar,spread,slip);
      if(exit){
        complete(open,bar.time,exit.exit,exit.reason,i);
        open=null;
      }else if(i-open.entryBar>=hold){
        const px=open.plan.side==="BUY"?bar.close:bar.close+spread;
        const exitPrice=px+(open.plan.side==="BUY"?-1:1)*slip;
        complete(open,bar.time,exitPrice,"TIME_STOP",i);
        open=null;
      }
    }else if(pending){
      // Pending limit only becomes eligible on bars strictly AFTER signal.
      if(i>pending.placedBar&&
         historicalLimitTouched(pending.plan,bar,spread)){
        const current:Open={
          plan:pending.plan,entryBar:i,entryAt:bar.time,
        };
        open=current;pending=null;filled++;
        // Conservative same-bar SL. Target cannot be claimed on an
        // unknown OHLC path after a limit fill within this bar.
        const exit=historicalBarExit(
          current.plan,bar,spread,slip,false);
        if(exit){
          complete(current,bar.time,exit.exit,exit.reason,i);
          open=null;
        }
      }else if(i-pending.placedBar>=expiry){
        pending=null;expired++;
      }
    }
    // If an order closed on the current candle, a NEW limit order can
    // only be filled on a following candle. Never same-bar signal/fill.
    if(!pending&&!open){
      const tfPayload={} as HfmMt5Snapshot["timeframes"];
      let enough=true;
      for(const tf of tfs){
        const length=cursors[tf],interval=HFM_MT5_TIMEFRAMES[tf];
        if(length<240){enough=false;break;}
        const window=history.timeframes[tf].slice(length-240,length);
        const lastClosed=stamps[tf][length-1];
        tfPayload[tf]={
          intervalSeconds:interval,
          volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
          lastCompletedAt:window.at(-1)!.time,
          lastCompletedAgeSeconds:(closeTime-lastClosed)/1000,
          // The source validator will copy/validate these once. Avoid
          // another 960 object allocations per M5 decision over 5 years.
          bars:window,
        };
      }
      if(enough){
        const isoTime=new Date(closeTime).toISOString();
        const payload:HfmMt5Snapshot={
          version:"HFM_MT5_BRIDGE_V1",broker:"HFM",platform:"MT5",
          symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",brokerVerified:true,
          status:"LIVE",generatedAt:isoTime,
          // Backtest-only reconstructed quote: actual broker tick not known.
          quote:{bid:bar.close,ask:bar.close+spread,spread,
            tickAt:isoTime,tickAgeSeconds:0},
          specification:history.specification,timeframes:tfPayload,warnings:[],
        };
        checked++;
        const source=inspectHfmMt5Snapshot(payload,new Date(closeTime));
        if(source.dataReady){
          if(firstEligibleAt===null)firstEligibleAt=isoTime;
          // Cache the EXACT same H4/H1 trend function as the live evaluator
          // until a new fully closed candle arrives on that timeframe.
          // A mismatch has always been a hard WAIT; skip expensive M15/M5
          // structure calculations without changing BUY/SELL decisions.
          let mismatch=false;
          if(!options.disableTrendPrefilter){
            for(const tf of ["H4","H1"] as const){
              if(trendCache[tf].cursor!==cursors[tf]){
                trendCache[tf]={
                  cursor:cursors[tf],
                  trend:hfmEmaTrend(tfPayload[tf]!.bars),
                };
              }
            }
            mismatch=trendCache.H4.trend==="NEUTRAL"||
              trendCache.H4.trend!==trendCache.H1.trend;
          }
          if(mismatch){
            noteWait("Arah EMA20/50/200 H4 dan H1 belum sejalan.");
          }else{
            const signal:HfmTechnicalSignal=evaluateHfmTechnicalSetup(
              payload,new Date(closeTime),variant);
            if(signal.status==="TECHNICAL_SETUP"&&
               signal.side&&signal.orderType&&
               signal.entry!==null&&signal.stopLoss!==null&&
               signal.takeProfit!==null){
              signals++;
              pending={placedBar:i,plan:{
                side:signal.side,orderType:signal.orderType,
                entry:signal.entry,stopLoss:signal.stopLoss,
                takeProfit:signal.takeProfit,signaledAt:isoTime,
              }};
            }else if(signal.status==="WAIT"){
              noteWait(signal.reasons[0]??"Tanpa konfirmasi setup yang valid.");
            }
          }
        }else{
          noteWait(source.blockers[0]??"Sumber candle historis belum valid.");
        }
      }
    }
    if(i%128===0){
      onProgress?.({processed:i+1,total:m5.length,signals,trades:trades.length});
      // Yield to React and avoid freezing browser while replaying ~20k bars.
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
  }
  // Ignore warm-up history (not enough H4/H1 EMA200 samples). Divide the
  // actually eligible historical evaluation window, not the entire file.
  const eligibleStartMs=firstEligibleAt?Date.parse(firstEligibleAt):
    Date.parse(history.to);
  const splitTime=eligibleStartMs+.7*(
    Date.parse(history.to)-eligibleStartMs);
  const first=trades.filter(t=>Date.parse(t.entryAt)<splitTime);
  const lastYearStart=Date.parse(history.to)-365*86400000;
  const lastYear=trades.filter(t=>Date.parse(t.entryAt)>=lastYearStart);
  const observedCoverageStart=new Date(Math.max(...tfs.map(tf=>
    Date.parse(history.timeframes[tf][0].time)))).toISOString();
  const fullRequestedPeriodAvailable=tfs.every(tf=>{
    const rows=history.timeframes[tf];
    return Date.parse(rows[0].time)-Date.parse(history.from)<=14*86400000&&
      Date.parse(history.to)-Date.parse(rows.at(-1)!.time)<=7*86400000;
  });
  const annualWindows:Array<{start:string;end:string;stats:HfmBacktestStats}>=[];
  let windowEnd=Date.parse(history.to);
  for(let y=0;y<5&&windowEnd>Date.parse(history.from);y++){
    const windowStart=y===4?Date.parse(history.from):
      Math.max(Date.parse(history.from),windowEnd-365*86400000);
    const windowTrades=trades.filter(t=>Date.parse(t.entryAt)>=windowStart&&
      Date.parse(t.entryAt)<windowEnd);
    annualWindows.unshift({start:new Date(windowStart).toISOString(),
      end:new Date(windowEnd).toISOString(),stats:summarize(windowTrades)});
    windowEnd=windowStart;
  }
  const last=trades.filter(t=>Date.parse(t.entryAt)>=splitTime);
  onProgress?.({processed:m5.length,total:m5.length,signals,trades:trades.length});
  return {
    engine:"HFM_MTF_CLOSED_BAR_V1",symbol:"XAUUSDc",
    researchVariant:variant,releaseStatus:"RESEARCH_ONLY",
    source:"LOCAL_HFM_MT5_HISTORICAL_OHLC",isTickAccurate:false,
    start:history.from,end:history.to,
    daysRequested:history.daysRequested,barsM5:m5.length,
    observedCoverageStart,fullRequestedPeriodAvailable,
    last12Months:summarize(lastYear),annualWindows,
    firstEligibleAt,chronologicalSplitAt:firstEligibleAt
      ?new Date(splitTime).toISOString():null,
    signals,filled,expired,pendingAtEnd:pending?1:0,openAtEnd:open?1:0,
    checkedClosedBars:checked,spreadFloorPoints:floor,slippagePrice:slip,
    commissionPrice:fee,limitExpiryBars:expiry,maxHoldBars:hold,
    chronologicalSplit:0.7,
    all:summarize(trades),first70Pct:summarize(first),last30Pct:summarize(last),
    trades,
    topWaitReasons:[...waitReasons.entries()].sort((a,b)=>b[1]-a[1])
      .slice(0,8).map(([reason,count])=>({reason,count})),
    warnings:[
      ...history.warnings,
      "Backtest historis OHLC HFM, bukan simulasi tick Bid/Ask lengkap.",
      ...(variant==="BASELINE"?[]:[
        "Varian "+variant+" hanya untuk riset dan tidak akan aktif otomatis pada rekomendasi live.",
      ]),
      ...(fullRequestedPeriodAvailable?[]:[
        "Histori awal/akhir tidak menutupi seluruh rentang diminta; JANGAN klaim sebagai uji penuh "+
          (history.periodYears??"120 hari")+" tahun.",
      ]),
      "Spread per M5 = maksimum spread Points MT5 pada bar dan floor asumsi "+
        floor+" points; spread intra-bar dapat berbeda.",
      "Order limit hanya aktif mulai M5 berikutnya. Jika SL dan TP keduanya "+
        "tersentuh satu candle, SL selalu dipilih.",
      "Biaya keluar adverse slippage "+slip+" dan biaya putaran "+
        fee+" dalam satuan pergerakan harga Gold per unit; angka asumsi.",
      "Kalender CPI/NFP/PPI/FOMC, server DST, financing dan antrean limit "+
        "tidak dimodelkan; hasil tidak memprediksi profit mendatang.",
      "Tidak ada penyesuaian parameter: 70/30 hanya laporan split kronologis.",
      "Pembagian 70/30 dihitung dari waktu candle pertama yang lolos kesiapan empat timeframe; histori sebelumnya hanya warm-up EMA200 H4.",
    ],
  };
}
