/**
 * Always-visible XAUUSDc Entry Zone RADAR for RESEARCH ONLY.
 * Recomputed from VERIFIED closed HFM candles; quotes are a current reference,
 * never broker orders, fills, a calibrated win probability or trade-ready advice.
 *
 * Previous cost-sensitive 5-year tests of 3 TikTok strategies were negative.
 * This radar does NOT imply positive expectancy and cannot override
 * the official news gate or any existing final Gold WAIT decision.
 */
import {
  inspectHfmMt5Snapshot,type HfmMt5Snapshot,type HfmMt5Bar,
} from "./hfm-mt5-bridge.ts";
import {emaSeries,atr14} from "./hfm-mt5-technical.ts";

export type RadarPhase="WAIT_DATA"|"WAIT_NEWS"|"WAIT_TREND"|"WATCHING";
export type RadarStage="WAIT_PULLBACK"|"WAIT_BREAKOUT"|"AT_ZONE"|"PASSED"|"TOO_FAR"|"RISK_BLOCKED";
export type RadarZone={
  id:"M5_EMA20_RETEST"|"M15_EMA20_RETEST"|"M5_RANGE_BREAKOUT";
  label:string;side:"BUY"|"SELL";
  entryLow:number;entryHigh:number;referenceEntry:number;
  stopLoss:number;tp1:number;tp2:number;tp3:number;
  invalidation:number;distanceUsd:number;spreadRiskPct:number;
  stage:RadarStage;reason:string;
  basedOnClosedCandleAt:string;expiresAt:string;
  tradeReady:false;
};
export type GoldEntryZoneRadar={
  version:"GOLD_ENTRY_ZONE_RADAR_V1";
  phase:RadarPhase;bias:"BULLISH"|"BEARISH"|"MIXED"|"UNKNOWN";
  bid:number|null;ask:number|null;spread:number|null;
  quoteTime:string|null;latestClosedM5:string|null;
  newsClear:boolean;reason:string;
  zones:RadarZone[];
  probability:null;profitRateVerified:false;
  finalDecision:"WAIT";tradeReady:false;automaticOrders:false;
};
const maxAge=15_000,MINUTE=60_000;
const finitePositive=(n:number)=>Number.isFinite(n)&&n>0;
const tickRound=(n:number,tick:number,digits:number,dir:"UP"|"DOWN")=>
  Number(((dir==="UP"?Math.ceil(n/tick-1e-8):Math.floor(n/tick+1e-8))*tick).toFixed(digits));
function biasOf(bars:HfmMt5Bar[]):"BULLISH"|"BEARISH"|"MIXED"{
  const closes=bars.map(x=>x.close);
  if(closes.length<65)return "MIXED";
  const e20=emaSeries(closes,20).at(-1),e50=emaSeries(closes,50).at(-1);
  if(e20===undefined||e50===undefined||
    !Number.isFinite(e20)||!Number.isFinite(e50))return "MIXED";
  return closes.at(-1)!>e20&&e20>e50?"BULLISH":
    closes.at(-1)!<e20&&e20<e50?"BEARISH":"MIXED";
}
function empty(phase:RadarPhase,reason:string,newsClear:boolean,
  snapshot:HfmMt5Snapshot|null|undefined):GoldEntryZoneRadar{
  return {
    version:"GOLD_ENTRY_ZONE_RADAR_V1",phase,bias:"UNKNOWN",
    bid:snapshot?.quote?.bid??null,ask:snapshot?.quote?.ask??null,
    spread:snapshot?.quote?.spread??null,
    quoteTime:snapshot?.quote?.tickAt??null,
    latestClosedM5:snapshot?.timeframes.M5?.lastCompletedAt??null,
    newsClear,reason,zones:[],probability:null,profitRateVerified:false,
    finalDecision:"WAIT",tradeReady:false,automaticOrders:false,
  };
}
export function buildGoldEntryZoneRadar(
  snapshot:HfmMt5Snapshot|null|undefined,
  newsVerifiedClear:boolean,
  now:Date=new Date(),
):GoldEntryZoneRadar{
  if(!Number.isFinite(+now))throw Error("Waktu radar tidak valid.");
  const assessed=inspectHfmMt5Snapshot(snapshot,now);
  if(!assessed.dataReady||!assessed.snapshot?.quote||
    !assessed.snapshot.specification)
    return empty("WAIT_DATA",assessed.blockers[0]??"Feed HFM belum siap.",
      newsVerifiedClear,assessed.snapshot??snapshot);
  const s=assessed.snapshot,{quote,specification:sp,timeframes}=s;
  if(!newsVerifiedClear)
    return empty("WAIT_NEWS",
      "Kalender resmi belum terverifikasi atau news blackout aktif. Zona entry tidak ditampilkan.",
      false,s);
  const m5=timeframes.M5?.bars,m15=timeframes.M15?.bars,h1=timeframes.H1?.bars;
  if(!m5||!m15||!h1)
    return empty("WAIT_DATA","Histori M5/M15/H1 belum lengkap.",true,s);
  const h1Bias=biasOf(h1),m15Bias=biasOf(m15);
  const bias=h1Bias===m15Bias?h1Bias:"MIXED";
  const result:GoldEntryZoneRadar={
    ...empty("WAIT_TREND","H1 dan M15 belum searah; jangan memaksakan BUY/SELL.",true,s),
    bias,
  };
  if(bias==="MIXED")return result;
  const side=bias==="BULLISH"?"BUY":"SELL";
  const buy=side==="BUY",market=buy?quote.ask:quote.bid;
  const atr5=atr14(m5),atr15=atr14(m15);
  const e5=emaSeries(m5.map(x=>x.close),20).at(-1);
  const e15=emaSeries(m15.map(x=>x.close),20).at(-1);
  if(!finitePositive(atr5??0)||!finitePositive(atr15??0)||
     !finitePositive(e5??0)||!finitePositive(e15??0))
    return {...result,phase:"WAIT_DATA",reason:"ATR/EMA tidak terhitung.",bias};
  const a5=atr5!,a15=atr15!,ema5=e5!,ema15=e15!;
  const recent=m5.slice(-8),high=Math.max(...recent.map(x=>x.high)),
    low=Math.min(...recent.map(x=>x.low));
  const expiryMs=Date.parse(m5.at(-1)!.time)+15*MINUTE;
  if(expiryMs<=+now)return {...result,phase:"WAIT_DATA",
    reason:"Radar menolak candle M5 lama; tidak menyegarkan level dari quote saja."};
  const expiresAt=new Date(expiryMs).toISOString();
  const candleTime=new Date(Date.parse(m5.at(-1)!.time)+5*MINUTE).toISOString();
  const maxDist=Math.max(a5*2.5,quote.spread*5);
  const riskFloor=Math.max(sp.minimumStopDistancePrice+sp.tickSize*2,
    quote.spread*4,sp.tickSize*10);
  const make=(id:RadarZone["id"],label:string,
    entryAnchor:number,width:number,structure:number,kind:"PULLBACK"|"BREAKOUT"):RadarZone=>{
    const entryLow=tickRound(entryAnchor-width,sp.tickSize,sp.digits,"DOWN");
    const entryHigh=tickRound(entryAnchor+width,sp.tickSize,sp.digits,"UP");
    // Use zone boundary nearest incoming price, NOT automatic market buy/sell.
    const entry=buy?entryHigh:entryLow;
    const slRaw=buy?Math.min(structure-a5*.12,entry-riskFloor):
      Math.max(structure+a5*.12,entry+riskFloor);
    const stopLoss=tickRound(slRaw,sp.tickSize,sp.digits,buy?"DOWN":"UP");
    const risk=Math.abs(entry-stopLoss);
    const calc=(multiple:number)=>tickRound(
      entry+(buy?1:-1)*risk*multiple,sp.tickSize,sp.digits,
      buy?"UP":"DOWN");
    const spreadRiskPct=Math.round(quote.spread/risk*1000)/10;
    const dist=Math.round(Math.abs(entry-market)*100)/100;
    let stage:RadarStage,reason:string;
    if(!finitePositive(risk)||risk>Math.max(a5*3.5,a15*2.0)||
       quote.spread>risk*.2||
       (buy?stopLoss>=entry:stopLoss<=entry)){
      stage="RISK_BLOCKED";
      reason="Jarak stop/spread tidak layak dibanding ATR atau spesifikasi MT5.";
    }else if(kind==="PULLBACK"){
      const above=buy?market>entryHigh:market<entryLow;
      const below=buy?market<entryLow:market>entryHigh;
      if(below){stage="PASSED";reason="Harga telah melewati area retest; tidak mengejar entry.";}
      else if(above&&dist>maxDist){
        stage="TOO_FAR";reason="Zona struktural terlalu jauh dari Bid/Ask aktual.";}
      else if(above){
        stage="WAIT_PULLBACK";reason="Tunggu harga kembali ke area EMA lalu konfirmasi candle; belum ada entry.";}
      else{
        stage="AT_ZONE";reason="Harga berada di area EMA, tetapi reaksi/reversal M5 belum dikonfirmasi.";}
    }else{
      const before=buy?market<entryLow:market>entryHigh;
      const beyond=buy?market>entryHigh:market<entryLow;
      if(beyond){stage="PASSED";reason="Harga melewati zona breakout; jangan mengejar breakout.";}
      else if(before&&dist>maxDist){
        stage="TOO_FAR";reason="Level breakout masih jauh dari pasar.";}
      else if(before){
        stage="WAIT_BREAKOUT";reason="Tunggu penutupan M5 melewati struktur; belum ada breakout terkonfirmasi.";}
      else{
        stage="AT_ZONE";reason="Harga di area trigger, tetapi penutupan M5/eksekusi belum terverifikasi.";}
    }
    return {id,label,side,entryLow,entryHigh,referenceEntry:entry,
      stopLoss,tp1:calc(1),tp2:calc(1.5),tp3:calc(2),
      invalidation:stopLoss,distanceUsd:dist,spreadRiskPct,
      stage,reason,basedOnClosedCandleAt:candleTime,expiresAt,
      tradeReady:false};
  };
  const m5Structure=buy?Math.min(...m5.slice(-12).map(x=>x.low)):
    Math.max(...m5.slice(-12).map(x=>x.high));
  const m15Structure=buy?Math.min(...m15.slice(-7).map(x=>x.low)):
    Math.max(...m15.slice(-7).map(x=>x.high));
  const trendRange=buy?high+sp.tickSize:low-sp.tickSize;
  const zones=[
    make("M5_EMA20_RETEST","M5 · EMA20 pullback",ema5,a5*.12,m5Structure,"PULLBACK"),
    make("M15_EMA20_RETEST","M15 · EMA20 retest",ema15,a5*.15,m15Structure,"PULLBACK"),
    make("M5_RANGE_BREAKOUT","M5 · 8-bar breakout",trendRange,a5*.08,
      m5Structure,"BREAKOUT"),
  ];
  return {...result,phase:"WATCHING",
    reason:"Tiga zona dihitung dari candle tertutup dan kuotasi HFM. " +
      "Zona bukan sinyal entry terkonfirmasi; TP1–TP3 adalah proyeksi R, bukan target tervalidasi.",
    zones};
}
