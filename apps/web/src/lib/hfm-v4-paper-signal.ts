/**
 * V4 "Adaptive MTF Pullback" is a NEW read-only paper-signal candidate.
 * This engine only sees verified current HFM XAUUSDc quote and fully closed
 * broker candles. It does not auto trade, predict a 75% win rate or place
 * broker orders. Strategy parameters are not backtest-validated yet.
 *
 * Distinct from V1: immediate paper entry at CURRENT ASK/BID (market
 * reference) after EMA50/200 H4/H1 regime + M15 pullback + M5 breakout.
 */
import {
  inspectHfmMt5Snapshot,type HfmMt5Snapshot,type HfmMt5Bar,
} from "./hfm-mt5-bridge.ts";
import {atr14,emaSeries,rsi14} from "./hfm-mt5-technical.ts";

export const HFM_V4_VERSION="HFM_V4_MTF_PULLBACK_PAPER_V1" as const;
export type V4PaperSignal={
  version:typeof HFM_V4_VERSION;
  symbol:"XAUUSDc";
  status:"WAIT"|"PAPER_SIGNAL";
  side:"BUY"|"SELL"|null;
  orderType:"MARKET_REFERENCE_ONLY"|null;
  entry:number|null;stopLoss:number|null;takeProfit:number|null;
  plannedRr:number|null;
  candleAt:string|null;quoteAt:string|null;generatedAt:string|null;
  quoteSpread:number|null;
  reason:string;
  reasons:string[];
  newsRisk:"NOT_CHECKED";
  execution:"NONE";
};
function wait(reason:string,snapshot?:HfmMt5Snapshot|null):V4PaperSignal{
  return {
    version:HFM_V4_VERSION,symbol:"XAUUSDc",status:"WAIT",
    side:null,orderType:null,entry:null,stopLoss:null,takeProfit:null,
    plannedRr:null,candleAt:null,quoteAt:null,
    generatedAt:snapshot?.generatedAt??null,quoteSpread:null,
    reason,reasons:[reason],newsRisk:"NOT_CHECKED",execution:"NONE",
  };
}
function snapPrice(value:number,tick:number,digits:number,way:"UP"|"DOWN"){
  const n=value/tick;
  const quantized=(way==="UP"?Math.ceil(n-1e-8):Math.floor(n+1e-8))*tick;
  return Number(quantized.toFixed(digits));
}
function alignedRegime(bars:HfmMt5Bar[]):"BUY"|"SELL"|null{
  const close=bars.map(b=>b.close);
  if(close.length<210)return null;
  const e50=emaSeries(close,50),e200=emaSeries(close,200);
  const last=close.at(-1)!,ema50=e50.at(-1)!,ema200=e200.at(-1)!;
  if(last>ema200&&ema50>ema200&&ema50>e50.at(-4)!)return "BUY";
  if(last<ema200&&ema50<ema200&&ema50<e50.at(-4)!)return "SELL";
  return null;
}
export function evaluateHfmV4PaperSignal(
  snapshot:HfmMt5Snapshot|null|undefined,now:Date=new Date(),
):V4PaperSignal{
  if(!snapshot)return wait("Bridge HFM belum tersedia.");
  const source=inspectHfmMt5Snapshot(snapshot,now);
  if(!source.dataReady||!source.snapshot?.quote||!source.snapshot.specification)
    return wait("Sumber belum LIVE: "+source.blockers.slice(0,2).join(" "),snapshot);
  const {quote,specification:spec,timeframes}=source.snapshot;
  const h4=timeframes.H4?.bars,h1=timeframes.H1?.bars,
    m15=timeframes.M15?.bars,m5=timeframes.M5?.bars;
  if(!h4||!h1||!m15||!m5)return wait("Data empat timeframe belum lengkap.",snapshot);
  const trendH4=alignedRegime(h4),trendH1=alignedRegime(h1);
  if(!trendH4||trendH4!==trendH1)
    return wait("H4 dan H1 belum sepakat pada tren EMA50/EMA200.",snapshot);
  const bullish=trendH4==="BUY";
  const m15Closes=m15.map(c=>c.close),m5Closes=m5.map(c=>c.close);
  const ema20M15=emaSeries(m15Closes,20).at(-1);
  const ema50M15=emaSeries(m15Closes,50).at(-1);
  const ema20M5=emaSeries(m5Closes,20).at(-1);
  const atr15=atr14(m15),atr5=atr14(m5),rsi=rsi14(m15Closes);
  if(ema20M15===undefined||ema50M15===undefined||
     ema20M5===undefined||atr15===null||atr5===null||rsi===null)
    return wait("Indikator dari candle tertutup belum lengkap.",snapshot);
  const recent15=m15.slice(-4),last15=m15.at(-1)!;
  const touched=bullish
    ?recent15.some(c=>c.low<=ema20M15)
    :recent15.some(c=>c.high>=ema20M15);
  const m15Confirmed=bullish
    ?touched&&last15.close>ema20M15&&last15.close>ema50M15&&rsi>=50&&rsi<=69
    :touched&&last15.close<ema20M15&&last15.close<ema50M15&&rsi>=31&&rsi<=50;
  if(!m15Confirmed)
    return wait("M15 belum mengonfirmasi pullback EMA20/50 + RSI searah tren.",snapshot);
  const last5=m5.at(-1)!,prev5=m5.at(-2)!;
  const body=Math.abs(last5.close-last5.open);
  const breakout=bullish
    ?last5.close>last5.open&&last5.close>ema20M5&&
      last5.close>prev5.high&&body>=.25*atr5
    :last5.close<last5.open&&last5.close<ema20M5&&
      last5.close<prev5.low&&body>=.25*atr5;
  if(!breakout)
    return wait("M5 belum membentuk breakout candle tertutup dengan body 0,25 ATR.",snapshot);
  if(quote.spread>Math.max(.05,.08*atr15))
    return wait("Spread aktual melebihi 8% ATR M15.",snapshot);
  const entry=bullish?quote.ask:quote.bid;
  if(Math.abs(entry-last5.close)>Math.max(atr5*.7,quote.spread*3))
    return wait("Harga aktual telah menjauh dari candle pemicu M5.",snapshot);
  const last8=m5.slice(-8);
  const support=Math.min(...last8.map(b=>b.low)),
    resistance=Math.max(...last8.map(b=>b.high));
  const tick=spec.tickSize,minStop=Math.max(
    spec.minimumStopDistancePrice,quote.spread*2,tick*5);
  const preliminary=bullish
    ?Math.min(support-.12*atr5,entry-1.2*atr5)
    :Math.max(resistance+.12*atr5,entry+1.2*atr5);
  const sl=snapPrice(preliminary,tick,spec.digits,bullish?"DOWN":"UP");
  const risk=Math.abs(entry-sl);
  if(!Number.isFinite(risk)||risk<minStop||risk>3.2*atr5)
    return wait("Jarak SL tidak memenuhi risiko ATR / batas broker.",snapshot);
  // Set fixed 2R hypothesis. *Not* calibrated to force a 75% win rate.
  const targetRr=2;
  const tp=snapPrice(entry+(bullish?1:-1)*targetRr*risk,
    tick,spec.digits,bullish?"UP":"DOWN");
  const actualRr=Math.abs(tp-entry)/risk;
  if(actualRr<1.99||!Number.isFinite(actualRr))
    return wait("TP/RR tidak valid setelah pembulatan tick broker.",snapshot);
  return {
    version:HFM_V4_VERSION,symbol:"XAUUSDc",status:"PAPER_SIGNAL",
    side:trendH4,orderType:"MARKET_REFERENCE_ONLY",entry,
    stopLoss:sl,takeProfit:tp,plannedRr:actualRr,
    candleAt:last5.time,quoteAt:quote.tickAt,
    generatedAt:snapshot.generatedAt,quoteSpread:quote.spread,
    reason:"Tren H4/H1, pullback M15, breakout M5 dan spread lolos skrining V4.",
    reasons:[
      "Hanya referensi harga Bid/Ask pada tick broker yang lolos pemeriksaan LIVE.",
      "SL struktur 8 candle M5 + ATR; TP 2R sebagai hipotesis, belum backtest 5 tahun.",
      "Tidak ada order broker, tidak ada validasi fill/latency dan berita ekonomi belum diperiksa.",
    ],
    newsRisk:"NOT_CHECKED",execution:"NONE",
  };
}
