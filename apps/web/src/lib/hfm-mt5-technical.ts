/**
 * Deterministic, read-only HFM XAUUSDc multi-timeframe technical screen.
 * Evaluates CLOSED broker candles only; never calls a trade/execution API.
 * Not a prediction, backtested edge, news calendar, or guaranteed entry.
 */
import {
  inspectHfmMt5Snapshot,
  type HfmMt5Snapshot,
  type HfmMt5Bar,
} from "./hfm-mt5-bridge.ts";
import {inspectMarketStructure,type MarketStructure} from "./hfm-mt5-structure.ts";

/** Research variants are never selected by the live panel implicitly. */
export type HfmResearchVariant="BASELINE"|"BODY_CONFIRM_0_3"|"TARGET_2R";

export type HfmTechnicalSignal = {
  status:"WAIT"|"TECHNICAL_SETUP";
  side:"BUY"|"SELL"|null;
  orderType:"BUY_LIMIT"|"SELL_LIMIT"|null;
  entry:number|null;
  stopLoss:number|null;
  takeProfit:number|null;
  riskReward:2|3|5|null;
  dataSource:"HFM_MT5_XAUUSDc_CLOSED_CANDLES";
  newsRisk:"UNVERIFIED";
  structure:{m15:MarketStructure|null;m5:MarketStructure|null};
  indicators:{
    h4Trend:"BULLISH"|"BEARISH"|"NEUTRAL";
    h1Trend:"BULLISH"|"BEARISH"|"NEUTRAL";
    m15Rsi:number|null;
    m15MacdHistogram:number|null;
    m15Atr:number|null;
    m5Atr:number|null;
    m5Ema20:number|null;
  };
  reasons:string[];
};

const finite=(v:number)=>Number.isFinite(v);
const round2=(v:number)=>Math.round(v*100)/100;
const blank=():HfmTechnicalSignal=>({
  status:"WAIT",side:null,orderType:null,entry:null,stopLoss:null,
  takeProfit:null,riskReward:null,
  dataSource:"HFM_MT5_XAUUSDc_CLOSED_CANDLES",newsRisk:"UNVERIFIED",
  structure:{m15:null,m5:null},
  indicators:{h4Trend:"NEUTRAL",h1Trend:"NEUTRAL",
    m15Rsi:null,m15MacdHistogram:null,m15Atr:null,m5Atr:null,m5Ema20:null},
  reasons:[],
});

export function emaSeries(values:number[],period:number):number[]{
  if(!Number.isInteger(period)||period<2||values.length<period)return [];
  if(values.some(v=>!finite(v)))return [];
  const out=Array<number>(values.length).fill(Number.NaN);
  let sum=0;
  for(let i=0;i<period;i++)sum+=values[i];
  let prev=sum/period;
  out[period-1]=prev;
  const multiplier=2/(period+1);
  for(let i=period;i<values.length;i++){
    prev=values[i]*multiplier+prev*(1-multiplier);
    out[i]=prev;
  }
  return out;
}

export function rsi14(closes:number[]):number|null{
  if(closes.length<16)return null;
  let gains=0,losses=0;
  for(let i=1;i<=14;i++){
    const diff=closes[i]-closes[i-1];
    gains+=Math.max(diff,0);losses+=Math.max(-diff,0);
  }
  gains/=14;losses/=14;
  for(let i=15;i<closes.length;i++){
    const diff=closes[i]-closes[i-1];
    gains=(gains*13+Math.max(diff,0))/14;
    losses=(losses*13+Math.max(-diff,0))/14;
  }
  if(losses===0)return gains===0?50:100;
  return 100-100/(1+gains/losses);
}

export function macdHistogram(closes:number[]):number|null{
  if(closes.length<40)return null;
  const fast=emaSeries(closes,12),slow=emaSeries(closes,26);
  if(fast.length===0||slow.length===0)return null;
  const macd=closes.slice(25).map((_,i)=>fast[i+25]-slow[i+25]);
  const sig=emaSeries(macd,9);
  if(sig.length===0)return null;
  const result=macd.at(-1)!-sig.at(-1)!;
  return finite(result)?result:null;
}

/** ATR(14), simple average of the latest 14 true ranges. */
export function atr14(bars:HfmMt5Bar[]):number|null{
  if(bars.length<15)return null;
  let sum=0;
  for(let i=bars.length-14;i<bars.length;i++){
    const candle=bars[i],previous=bars[i-1];
    sum+=Math.max(candle.high-candle.low,
      Math.abs(candle.high-previous.close),
      Math.abs(candle.low-previous.close));
  }
  const value=sum/14;
  return finite(value)&&value>0?value:null;
}

export function hfmEmaTrend(bars:HfmMt5Bar[]):"BULLISH"|"BEARISH"|"NEUTRAL"{
  const close=bars.map(v=>v.close);
  if(close.length<210)return "NEUTRAL";
  const e20=emaSeries(close,20),e50=emaSeries(close,50),e200=emaSeries(close,200);
  const last=close.at(-1)!;
  const v20=e20.at(-1)!,v50=e50.at(-1)!,v200=e200.at(-1)!;
  const prev20=e20.at(-6)!;
  if(last>v20&&v20>v50&&v50>v200&&v20>prev20)return "BULLISH";
  if(last<v20&&v20<v50&&v50<v200&&v20<prev20)return "BEARISH";
  return "NEUTRAL";
}

function priceToTick(
  value:number,tick:number,digits:number,mode:"UP"|"DOWN",
):number{
  const n=value/tick;
  // Do not hardcode two decimals: obey MT5 digits/tick size after rounding.
  const quantized=(mode==="UP"?Math.ceil(n-1e-8):Math.floor(n+1e-8))*tick;
  return Number(quantized.toFixed(digits));
}

function nearestH1Barrier(
  bars:HfmMt5Bar[],entry:number,side:"BUY"|"SELL",
):number|null{
  const recent=bars.slice(-48);
  // Fractal pivot uses only already closed H1 bars, excluding newest.
  const pivots:number[]=[];
  for(let i=2;i<recent.length-2;i++){
    if(side==="BUY"){
      if(recent[i].high>recent[i-1].high&&recent[i].high>recent[i-2].high&&
         recent[i].high>recent[i+1].high&&recent[i].high>recent[i+2].high&&
         recent[i].high>entry)pivots.push(recent[i].high);
    }else if(recent[i].low<recent[i-1].low&&recent[i].low<recent[i-2].low&&
             recent[i].low<recent[i+1].low&&recent[i].low<recent[i+2].low&&
             recent[i].low<entry)pivots.push(recent[i].low);
  }
  if(pivots.length===0)return null;
  return side==="BUY"?Math.min(...pivots):Math.max(...pivots);
}

export function evaluateHfmTechnicalSetup(
  snapshot:HfmMt5Snapshot|null|undefined,now:Date=new Date(),
  variant:HfmResearchVariant="BASELINE",
):HfmTechnicalSignal{
  const result=blank();
  if(!snapshot){
    result.reasons.push("Bridge HFM belum terhubung. WAIT.");
    return result;
  }
  const source=inspectHfmMt5Snapshot(snapshot,now);
  if(!source.dataReady||!source.snapshot?.quote||!source.snapshot.specification){
    result.reasons.push(...source.blockers.slice(0,6));
    if(result.reasons.length===0)result.reasons.push("Data broker tidak siap.");
    return result;
  }
  const {quote,specification,timeframes}=source.snapshot;
  const h4=timeframes.H4?.bars,h1=timeframes.H1?.bars,
    m15=timeframes.M15?.bars,m5=timeframes.M5?.bars;
  if(!h4||!h1||!m15||!m5){
    result.reasons.push("Histori M5/M15/H1/H4 belum tersedia.");return result;
  }
  result.indicators.h4Trend=hfmEmaTrend(h4);
  result.indicators.h1Trend=hfmEmaTrend(h1);
  const m15Structure=inspectMarketStructure(m15,specification.tickSize);
  const m5Structure=inspectMarketStructure(m5,specification.tickSize);
  result.structure={m15:m15Structure,m5:m5Structure};
  const m15Closes=m15.map(x=>x.close),m5Closes=m5.map(x=>x.close);
  const rsi=rsi14(m15Closes),macd=macdHistogram(m15Closes),
    atr15=atr14(m15),atr5=atr14(m5),
    ema5=emaSeries(m5Closes,20).at(-1);
  result.indicators.m15Rsi=rsi===null?null:round2(rsi);
  result.indicators.m15MacdHistogram=macd===null?null:round2(macd);
  result.indicators.m15Atr=atr15===null?null:round2(atr15);
  result.indicators.m5Atr=atr5===null?null:round2(atr5);
  result.indicators.m5Ema20=ema5===undefined?null:round2(ema5);
  if(rsi===null||macd===null||atr15===null||atr5===null||
     ema5===undefined||!finite(ema5)){
    result.reasons.push("Indikator dari candle tertutup belum dapat dihitung.");
    return result;
  }
  if(result.indicators.h4Trend==="NEUTRAL"||
     result.indicators.h4Trend!==result.indicators.h1Trend){
    result.reasons.push("Arah EMA20/50/200 H4 dan H1 belum sejalan.");
    return result;
  }
  const side=result.indicators.h4Trend==="BULLISH"?"BUY":"SELL";
  const bull=side==="BUY";
  const aligned=side==="BUY"?"BULLISH":"BEARISH";
  const other=side==="BUY"?"BEARISH":"BULLISH";
  const recentStructure=m15Structure.lastEvent;
  if(!recentStructure||recentStructure.barsAgo>16||
     recentStructure.side!==aligned){
    result.reasons.push(recentStructure&&recentStructure.side===other
      ?"Struktur M15 terakhir melawan arah tren H4/H1. WAIT sampai konfirmasi BOS/CHoCH searah."
      :"Belum ada BOS/CHoCH M15 terkonfirmasi dalam 16 candle tertutup terakhir.");
    return result;
  }
  const opposingSweep=m5Structure.lastSweep;
  if(opposingSweep&&opposingSweep.barsAgo<=3&&opposingSweep.side===other){
    result.reasons.push("Sweep likuiditas M5 terbaru melawan arah setup. WAIT konfirmasi lebih kuat.");
    return result;
  }
  const m15Ema50=emaSeries(m15Closes,50).at(-1)!;
  const m15Close=m15Closes.at(-1)!;
  const m5Last=m5.at(-1)!;
  const m5Prev=m5.at(-2)!;
  if(bull?!(rsi>=50&&rsi<=72&&macd>0&&m15Close>m15Ema50):
    !(rsi<=50&&rsi>=28&&macd<0&&m15Close<m15Ema50)){
    result.reasons.push("RSI14, MACD12/26/9, atau EMA50 M15 belum mendukung arah "+side+".");
    return result;
  }
  if(bull?!(m5Last.close>m5Last.open&&m5Last.close>ema5&&
               m5Last.close>m5Prev.close):
    !(m5Last.close<m5Last.open&&m5Last.close<ema5&&
      m5Last.close<m5Prev.close)){
    result.reasons.push("Candle M5 tertutup belum memberi konfirmasi momentum "+side+".");
    return result;
  }
  // Research-only V2 requires a non-trivial real candle body. No future bars.
  // This is deliberately AFTER the baseline candle momentum screen.
  if(variant==="BODY_CONFIRM_0_3"&&
     Math.abs(m5Last.close-m5Last.open)<.3*atr5){
    result.reasons.push("V2 riset: body M5 belum mencapai 0,3 ATR14 M5.");
    return result;
  }
  if(atr15/m15Close<0.0002||atr15/m15Close>0.03){
    result.reasons.push("Volatilitas ATR M15 berada di luar batas riset.");
    return result;
  }
  if(quote.spread>Math.max(.05,atr15*.08)){
    result.reasons.push("Spread broker terlalu tinggi dibanding ATR M15.");
    return result;
  }
  if(Math.abs(m15Close-(bull?quote.ask:quote.bid))>atr15*1.6){
    result.reasons.push("Harga Bid/Ask sudah terlalu jauh dari candle M15 selesai.");
    return result;
  }
  const entry=priceToTick(ema5,specification.tickSize,specification.digits,bull?"DOWN":"UP");
  const market=bull?quote.ask:quote.bid;
  const distance=Math.abs(market-entry);
  const minDistance=Math.max(specification.minimumStopDistancePrice,
    quote.spread,specification.tickSize*2);
  if((bull?entry>=market:entry<=market)||distance<minDistance||
     distance>atr15*.75){
    result.reasons.push("EMA20 M5 belum menyediakan LIMIT pullback yang dekat dan valid terhadap Bid/Ask aktual.");
    return result;
  }
  const recentM5=m5.slice(-8);
  const swing=bull?Math.min(...recentM5.map(x=>x.low)):
    Math.max(...recentM5.map(x=>x.high));
  const buffer=Math.max(specification.tickSize*2,atr5*.15);
  const sl=priceToTick(bull?
    Math.min(swing,entry-atr5*.8)-buffer:
    Math.max(swing,entry+atr5*.8)+buffer,
    specification.tickSize,specification.digits,bull?"DOWN":"UP");
  const risk=bull?entry-sl:sl-entry;
  if(risk<Math.max(specification.minimumStopDistancePrice,
    quote.spread*2,specification.tickSize*5)||risk>atr15*2.5){
    result.reasons.push("Jarak SL struktur M5 di luar batas broker/ATR.");
    return result;
  }
  if(bull?quote.bid-sl<specification.minimumStopDistancePrice:
    sl-quote.ask<specification.minimumStopDistancePrice){
    result.reasons.push("SL terlalu dekat ke harga pasar untuk persyaratan stop broker.");
    return result;
  }
  const barrier=nearestH1Barrier(h1,entry,side);
  if(barrier===null){
    result.reasons.push("Tidak ditemukan pivot H1 tertutup sebagai batas target.");
    return result;
  }
  // Require room *before* nearest H1 pivot. Never fabricate 3R/5R targets.
  const room=(bull?barrier-entry:entry-barrier)-Math.max(quote.spread,
    specification.tickSize*2);
  if(room<3*risk){
    result.reasons.push("Resistance/support H1 terlalu dekat: target 1:3 tidak layak.");
    return result;
  }
  const desired:2|3|5=variant==="TARGET_2R"?2:(room>=5*risk?5:3);
  const tp=priceToTick(entry+(bull?1:-1)*desired*risk,
    specification.tickSize,specification.digits,bull?"UP":"DOWN");
  const actualRR=Math.abs(tp-entry)/risk;
  if(!finite(actualRR)||actualRR+0.00001<desired||
     (bull?tp>=barrier:tp<=barrier)){
    result.reasons.push("TP tidak lolos validasi pivot H1 atau pembulatan tick.");
    return result;
  }
  result.status="TECHNICAL_SETUP";
  result.side=side;
  result.orderType=bull?"BUY_LIMIT":"SELL_LIMIT";
  result.entry=entry;
  result.stopLoss=sl;
  result.takeProfit=tp;
  result.riskReward=desired;
  result.reasons=[
    "H4 dan H1 selaras berdasarkan EMA20/50/200; BOS/CHoCH M15 telah terkonfirmasi dengan candle tertutup.",
    "M15 RSI/MACD dan candle M5 mendukung arah, tanpa sweep likuiditas M5 yang baru melawan setup.",
    "Limit entry berasal dari EMA20 M5 dan berjarak wajar dari quote broker; SL memakai struktur M5 + ATR.",
    "TP dibatasi pivot H1 dengan RR "+desired+":1 sebelum spread/komisi/slippage.",
    ...(variant==="BASELINE"?[]:["VARIAN RISET "+variant+
      " belum terbukti pada out-of-sample independen; bukan sinyal live."]),
    "Kalender CPI/NFP/PPI/FOMC belum diperiksa otomatis; cek berita dan aturan trading HFM sebelum menempatkan order.",
  ];
  return result;
}
