/**
 * Cost-stressed, closed-M5 bar replay for the two TikTok strategies with
 * explicitly defined hard targets: NY M15 ORB and NY M5 FVG.
 *
 * IMPORTANT: approximate OHLC, NOT tick-level MT5 Strategy Tester. Historical
 * event calendar unverified => this cannot certify production readiness.
 * No live orders, monetary PnL, position sizes, tuning or strategy promotion.
 */
import type {HfmHistory,HfmHistoryBar,HfmBacktestStats} from "./hfm-mt5-backtest.ts";
export type PilotStrategy="NY_M15_ORB"|"NY_M5_FVG"|"NY_M30_BUY";
export type PilotTrade={
  strategy:PilotStrategy;sessionDateNY:string;
  direction:"BUY"|"SELL";signalAt:string;entryAt:string;exitAt:string;
  entry:number;stop:number;target:number|null;exit:number;
  exitReason:"STOP"|"TARGET"|"SESSION_CLOSE";
  pnlR:number;holdingBars:number;
};
export type PilotSummary={
  strategy:PilotStrategy;testedSessions:number;missingAnchor:number;
  signals:number;ambiguous:number;censored:number;
  all:HfmBacktestStats;first70Pct:HfmBacktestStats;last30Pct:HfmBacktestStats;
  last12Months:HfmBacktestStats;
};
export type GoldTikTokPilotReport={
  engine:"GOLD_TIKTOK_CLOSED_M5_OHLC_PILOT_V1";
  symbol:"XAUUSDc";tickAccurate:false;historicNewsVerified:false;
  source:"LOCAL_HFM_MT5_HISTORICAL_OHLC";
  start:string;end:string;barsM5:number;spreadFloorPoints:number;
  slippagePrice:number;commissionPrice:number;
  splitAt:string|null;sessionCount:number;
  summaries:PilotSummary[];trades:PilotTrade[];
  researchOnly:true;tradeReady:false;automaticOrders:false;
  warnings:string[];
};
type TimedBar={b:HfmHistoryBar;ts:number;minute:number};
type Session={date:string;bars:TimedBar[]};
type SessionTrial={trade:PilotTrade|null;signal:boolean;
  ambiguous:boolean;censored:boolean;missingAnchor:boolean};
const NY_ZONE="America/New_York",MINUTE=60_000,STEP=5*MINUTE;
const nyFormatter=new Intl.DateTimeFormat("en-CA",{
  timeZone:NY_ZONE,year:"numeric",month:"2-digit",day:"2-digit",
  hour:"2-digit",minute:"2-digit",hourCycle:"h23",
});
function nyParts(ms:number):{day:string;minute:number}{
  const p=nyFormatter.formatToParts(new Date(ms));
  const get=(t:string)=>p.find(x=>x.type===t)?.value??"";
  return {day:get("year")+"-"+get("month")+"-"+get("day"),
    minute:Number(get("hour"))*60+Number(get("minute"))};
}
const sum=(trades:PilotTrade[]):HfmBacktestStats=>{
  let wins=0,losses=0,breakeven=0,pos=0,neg=0,equity=0,peak=0,dd=0;
  for(const t of trades){
    if(t.pnlR>1e-8){wins++;pos+=t.pnlR;}
    else if(t.pnlR< -1e-8){losses++;neg-=t.pnlR;}
    else breakeven++;
    equity+=t.pnlR;peak=Math.max(peak,equity);
    dd=Math.max(dd,peak-equity);
  }
  return {trades:trades.length,wins,losses,breakeven,
    winRate:trades.length?wins/trades.length:null,netR:equity,
    expectancyR:trades.length?equity/trades.length:null,
    profitFactor:neg>0?pos/neg:null,maxDrawdownR:dd};
};
function sessionsFromHistory(rows:HfmHistoryBar[]):Session[]{
  const map=new Map<string,TimedBar[]>();
  let prior=0;
  for(const b of rows){
    const ts=Date.parse(b.time);
    if(!Number.isFinite(ts)||ts<=prior)
      throw Error("Riwayat M5 tidak urut atau mengandung timestamp invalid.");
    prior=ts;
    const local=nyParts(ts);
    if(local.minute<570||local.minute>960)continue;
    const list=map.get(local.day)??[];
    list.push({b,ts,minute:local.minute});
    if(!map.has(local.day))map.set(local.day,list);
  }
  return [...map].sort(([a],[b])=>a.localeCompare(b))
    .map(([date,bars])=>({date,bars}));
}
function anchor(session:Session,count:number){
  const rows=session.bars.slice(0,count);
  if(rows.length!==count||rows[0].minute!==570||
    rows.some((b,i)=>b.minute!==570+i*5||
      (i>0&&b.ts!==rows[i-1].ts+STEP)))return null;
  return {high:Math.max(...rows.map(r=>r.b.high)),
    low:Math.min(...rows.map(r=>r.b.low))};
}
type Settings={point:number;tick:number;digits:number;
  spreadFloor:number;slip:number;fee:number};
const spread=(b:HfmHistoryBar,x:Settings)=>
  Math.max(b.spreadPoints,x.spreadFloor)*x.point;
function q(price:number,x:Settings,up:boolean){
  const t=up?Math.ceil(price/x.tick-1e-8):Math.floor(price/x.tick+1e-8);
  return Number((t*x.tick).toFixed(x.digits));
}
type Position={side:"BUY"|"SELL";entry:number;stop:number;target:number|null;
  signalAt:string;entryAt:string;entryIndex:number};
function replayExit(session:Session,position:Position,
  kind:PilotStrategy,x:Settings):PilotTrade|null{
  const bars=session.bars,cutoff=kind==="NY_M15_ORB"?945:960;
  const long=position.side==="BUY",risk=Math.abs(position.entry-position.stop);
  if(risk<Math.max(x.tick*5,x.point*x.spreadFloor*3))return null;
  let closed:{price:number;time:string;index:number;
    reason:PilotTrade["exitReason"]}|null=null;
  for(let i=position.entryIndex;i<bars.length;i++){
    const item=bars[i],b=item.b,sp=spread(b,x);
    const exitTime=new Date(item.ts).toISOString();
    // Open of the first candle at or after the scheduled close.
    // No fabricated overnight fills if the bar at cutoff is missing.
    if(item.minute>=cutoff){
      if(item.minute>cutoff+5)break;
      const px=(long?b.open:b.open+sp)+(long?-x.slip:x.slip);
      closed={price:px,time:exitTime,index:i,reason:"SESSION_CLOSE"};
      break;
    }
    const stopHit=long?b.low<=position.stop:
      b.high+sp>=position.stop;
    if(stopHit){
      const px=(long?Math.min(position.stop,b.open):
        Math.max(position.stop,b.open+sp))+(long?-x.slip:x.slip);
      closed={price:px,time:exitTime,index:i,reason:"STOP"};
      break;
    }
    // TP cannot be claimed on the SAME candle as an intrabar stop fill.
    if(i>position.entryIndex){
      const target=position.target;
      const targetHit=target!==null&&(long?
        b.high>=target:b.low+sp<=target);
      if(targetHit){
        const px=position.target+(long?-x.slip:x.slip);
        closed={price:px,time:exitTime,index:i,reason:"TARGET"};
        break;
      }
    }
  }
  if(!closed)return null;
  const pnlPrice=(long?1:-1)*(closed.price-position.entry)-x.fee;
  return {
    strategy:kind,sessionDateNY:session.date,direction:position.side,
    signalAt:position.signalAt,entryAt:position.entryAt,
    exitAt:closed.time,entry:position.entry,stop:position.stop,
    target:position.target,exit:closed.price,exitReason:closed.reason,
    pnlR:pnlPrice/risk,holdingBars:closed.index-position.entryIndex+1,
  };
}
const noTrial=(missingAnchor=false):SessionTrial=>({
  trade:null,signal:false,ambiguous:false,censored:false,missingAnchor,
});
function orbTrial(session:Session,x:Settings):SessionTrial{
  const a=anchor(session,3);
  if(!a)return noTrial(true);
  const buy=q(a.high+x.tick,x,true),sell=q(a.low-x.tick,x,false);
  if(buy<=sell)return noTrial();
  const rows=session.bars;
  for(let i=3;i<rows.length;i++){
    const item=rows[i],b=item.b;
    if(item.minute>=945)break;
    const sp=spread(b,x);
    const bull=b.high+sp>=buy,bear=b.low<=sell;
    if(!bull&&!bear)continue;
    if(bull&&bear)return {trade:null,signal:true,ambiguous:true,
      censored:false,missingAnchor:false};
    const side=bull?"BUY":"SELL";
    const entry=side==="BUY"
      ?Math.max(buy,b.open+sp)+x.slip
      :Math.min(sell,b.open)-x.slip;
    const stop=side==="BUY"
      ?q(Math.max(a.low,entry*.997),x,false)
      :q(Math.min(a.high,entry*1.003),x,true);
    const target=side==="BUY"
      ?q(entry*1.01,x,true):q(entry*.99,x,false);
    const risk=Math.abs(entry-stop);
    if(!Number.isFinite(entry)||!Number.isFinite(risk)||
      risk<Math.max(x.tick*5,sp*3)||(
        side==="BUY"?(stop>=entry||target<=entry):
          (stop<=entry||target>=entry)))return {trade:null,
      signal:true,ambiguous:false,censored:true,missingAnchor:false};
    const position:Position={side,entry,stop,target,
      signalAt:new Date(rows[2].ts+STEP).toISOString(),
      entryAt:new Date(item.ts).toISOString(),entryIndex:i};
    const trade=replayExit(session,position,"NY_M15_ORB",x);
    return {trade,signal:true,ambiguous:false,
      censored:trade===null,missingAnchor:false};
  }
  return noTrial();
}
/** NY M30 09:30–10:00, BUY ONLY, without inventing a fixed TP.
 * Lower breakout is ignored; buy stop may remain active until 16:00 ET.
 */
function m30Trial(session:Session,x:Settings):SessionTrial{
  const a=anchor(session,6);
  if(!a)return noTrial(true);
  const level=q(a.high+x.tick,x,true);
  for(let i=6;i<session.bars.length;i++){
    const item=session.bars[i],b=item.b;
    if(item.minute>=960)break;
    const sp=spread(b,x);
    if(b.high+sp<level)continue;
    const entry=Math.max(level,b.open+sp)+x.slip;
    const stop=q(a.low-x.tick,x,false);
    const risk=entry-stop;
    if(!Number.isFinite(risk)||risk<Math.max(x.tick*5,sp*3))
      return {trade:null,signal:true,ambiguous:false,
        censored:true,missingAnchor:false};
    const position:Position={side:"BUY",entry,stop,target:null,
      signalAt:new Date(session.bars[5].ts+STEP).toISOString(),
      entryAt:new Date(item.ts).toISOString(),entryIndex:i};
    const trade=replayExit(session,position,"NY_M30_BUY",x);
    return {trade,signal:true,ambiguous:false,
      censored:trade===null,missingAnchor:false};
  }
  return noTrial();
}
function fvgTrial(session:Session,x:Settings):SessionTrial{
  const a=anchor(session,1);
  if(!a)return noTrial(true);
  const rows=session.bars;
  // At time bar k closes, submit a market-on-next-bar candidate.
  for(let k=3;k+1<rows.length;k++){
    const last=rows[k],mid=rows[k-1],first=rows[k-2],next=rows[k+1];
    if(last.minute>=655||next.minute>=660)break;
    if(first.minute<575||mid.ts-first.ts!==STEP||
      last.ts-mid.ts!==STEP||next.ts-last.ts!==STEP)continue;
    if(first.b.close<a.low||first.b.close>a.high)continue;
    const bull=mid.b.close>a.high&&last.b.low>first.b.high;
    const bear=mid.b.close<a.low&&last.b.high<first.b.low;
    if(!bull&&!bear)continue;
    const side=bull?"BUY":"SELL",sp=spread(next.b,x);
    const entry=(side==="BUY"?next.b.open+sp:next.b.open)+
      (side==="BUY"?x.slip:-x.slip);
    const stop=side==="BUY"?q(mid.b.low,x,false):q(mid.b.high,x,true);
    const risk=Math.abs(entry-stop);
    if(!Number.isFinite(entry)||risk<Math.max(x.tick*5,sp*3)||
       (side==="BUY"?stop>=entry:stop<=entry))
      return {trade:null,signal:true,ambiguous:false,
        censored:true,missingAnchor:false};
    const target=side==="BUY"
      ?q(entry+2*risk,x,true):q(entry-2*risk,x,false);
    const position:Position={side,entry,stop,target,
      signalAt:new Date(last.ts+STEP).toISOString(),
      entryAt:new Date(next.ts).toISOString(),entryIndex:k+1};
    const trade=replayExit(session,position,"NY_M5_FVG",x);
    return {trade,signal:true,ambiguous:false,censored:trade===null,
      missingAnchor:false};
  }
  return noTrial();
}
export type PilotOptions={spreadFloorPoints?:number;
  slippagePrice?:number;commissionPrice?:number};
export async function runGoldTikTokPilotBacktest(
  history:HfmHistory,
  onProgress?:(p:{processed:number;total:number;signals:number;trades:number})=>void,
  options:PilotOptions={},
):Promise<GoldTikTokPilotReport>{
  if(history.version!=="HFM_MT5_HISTORY_V1"||
     history.symbol!=="XAUUSDc"||history.broker!=="HFM")
    throw Error("Hanya menerima histori HFM XAUUSDc yang terverifikasi.");
  const floor=options.spreadFloorPoints??50,
    slip=options.slippagePrice??.05,fee=options.commissionPrice??.02;
  if(!Number.isInteger(floor)||floor<0||floor>300||
     !Number.isFinite(slip)||slip<0||slip>3||
     !Number.isFinite(fee)||fee<0||fee>3)
    throw Error("Asumsi biaya dan slippage pilot tidak valid.");
  const {point,tickSize,digits}=history.specification;
  if(point<=0||tickSize<=0||digits<0||digits>10||
     !Array.isArray(history.timeframes.M5))
    throw Error("Spesifikasi HFM atau data M5 tidak valid.");
  const x:Settings={point,tick:tickSize,digits,
    spreadFloor:floor,slip,fee};
  const allSessions=sessionsFromHistory(history.timeframes.M5);
  const splitIdx=Math.floor(allSessions.length*.7);
  const splitAt=allSessions[splitIdx]?.date??null;
  const endMs=Date.parse(history.to);
  const first12=new Date(endMs-365*86400_000).toISOString().slice(0,10);
  const byStrategy=new Map<PilotStrategy,{trades:PilotTrade[];
    missingAnchor:number;signals:number;ambiguous:number;censored:number}>();
  for(const id of ["NY_M15_ORB","NY_M5_FVG","NY_M30_BUY"] as PilotStrategy[])
    byStrategy.set(id,{trades:[],missingAnchor:0,signals:0,ambiguous:0,censored:0});
  let allSignals=0,allTrades=0;
  for(let i=0;i<allSessions.length;i++){
    const session=allSessions[i];
    for(const [id,trial] of [
      ["NY_M15_ORB",orbTrial(session,x)],
      ["NY_M5_FVG",fvgTrial(session,x)],
      ["NY_M30_BUY",m30Trial(session,x)],
    ] as [PilotStrategy,SessionTrial][]){
      const group=byStrategy.get(id)!;
      if(trial.missingAnchor)group.missingAnchor++;
      if(trial.signal){group.signals++;allSignals++;}
      if(trial.ambiguous)group.ambiguous++;
      if(trial.censored)group.censored++;
      if(trial.trade){group.trades.push(trial.trade);allTrades++;}
    }
    if((i+1)%50===0){
      onProgress?.({processed:i+1,total:allSessions.length,
        signals:allSignals,trades:allTrades});
      // Keep the local browser responsive on multi-year M5 files.
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
  }
  onProgress?.({processed:allSessions.length,total:allSessions.length,
    signals:allSignals,trades:allTrades});
  const summaries=[...byStrategy].map(([strategy,r]):PilotSummary=>({
    strategy,testedSessions:allSessions.length,missingAnchor:r.missingAnchor,
    signals:r.signals,ambiguous:r.ambiguous,censored:r.censored,
    all:sum(r.trades),
    first70Pct:sum(r.trades.filter(t=>splitAt===null||
      t.sessionDateNY<splitAt)),
    last30Pct:sum(r.trades.filter(t=>splitAt!==null&&
      t.sessionDateNY>=splitAt)),
    last12Months:sum(r.trades.filter(t=>t.sessionDateNY>=first12)),
  }));
  const trades=[...byStrategy.values()].flatMap(r=>r.trades)
    .sort((a,b)=>a.entryAt.localeCompare(b.entryAt));
  return {
    engine:"GOLD_TIKTOK_CLOSED_M5_OHLC_PILOT_V1",
    symbol:"XAUUSDc",tickAccurate:false,historicNewsVerified:false,
    source:"LOCAL_HFM_MT5_HISTORICAL_OHLC",start:history.from,end:history.to,
    barsM5:history.timeframes.M5.length,spreadFloorPoints:floor,
    slippagePrice:slip,commissionPrice:fee,
    splitAt,sessionCount:allSessions.length,
    summaries,trades,researchOnly:true,tradeReady:false,automaticOrders:false,
    warnings:[
      "OHLC M5 bukan tick-level: intrabar order, spread dan eksekusi bukan data sebenarnya.",
      "Tidak tersedia kalender news historis yang diverifikasi: hasil TIDAK mewakili sistem live dengan news blackout.",
      "NY ORB dua arah menggunakan asumsi hanya order pertama dan mengabaikan bar yang menyentuh kedua sisi.",
      "TP pada candle entry FVG/ORB tidak dikreditkan karena urutan intra-bar tidak diketahui; stop selalu diutamakan.",
      "Asumsi slippage dan komisi dalam satuan harga XAUUSD per oz, bukan USD PnL akun.",
      "Ini hanya tiga dari enam strategi. SMA tanpa stop tidak boleh diuji sebagai sinyal entry.",
      "Tanpa konfirmasi OOS independen dan akun demo, tidak boleh menaikkan sinyal menjadi entry siap pakai.",
    ],
  };
}
