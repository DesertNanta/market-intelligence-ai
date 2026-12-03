import {calculateIndicators,type Candle} from "./market-csv.ts";
import type {GoldQuoteSnapshot} from "./gold-intraday-provider.ts";
export type GoldBrokerInput={
  bid:number;ask:number;observedAt:string;
};
export type GoldRetestPlan={
  version:"XAUUSD_H1_RETEST_V1";
  dataSource:"EODHD_INTRADAY_H1";
  priceSource:GoldQuoteSnapshot["source"];
  referencePrice:number;
  priceAsOf:string;
  lastCompletedH1:string;
  action:"NO_AUTOMATED_ORDER";
  decision:"BUY"|"SELL"|"WAIT";
  orderType:"BUY_LIMIT"|"SELL_LIMIT"|null;
  status:"INDICATIVE_ONLY"|"MANUAL_REVIEW_REQUIRED"|"WAIT";
  entry:number|null;stopLoss:number|null;takeProfit1:number|null;takeProfit2:number|null;
  riskPerOunce:number|null;rewardRisk1:number|null;rewardRisk2:number|null;
  distanceFromReferenceUsd:number|null;
  distanceFromReferencePercent:number|null;
  evidence:{
    ema20:number|null;ema50:number|null;rsi14:number|null;atr14:number|null;
    support:number|null;resistance:number|null;
    sourceForTp2:"SWING_LEVEL"|"ATR_EXTENSION"|"NONE";
  };
  reasons:string[];
  expiresAt:string;
  warnings:string[];
};
const round=(n:number)=>Math.round(n*100)/100;
const pivot=(bars:Candle[],side:"HIGH"|"LOW"):number[]=>{
  const values:number[]=[];
  for(let i=2;i<bars.length-2;i++){
    const x=side==="HIGH"?bars[i].high:bars[i].low;
    const surrounding=[bars[i-2],bars[i-1],bars[i+1],bars[i+2]]
      .map(b=>side==="HIGH"?b.high:b.low);
    if(side==="HIGH" ? surrounding.every(y=>x>y):surrounding.every(y=>x<y)){
      values.push(x);
    }
  }
  return values;
};
export function validateBrokerGoldQuote(
  input:GoldBrokerInput,now:Date=new Date(),
):GoldQuoteSnapshot{
  const time=Date.parse(input.observedAt);
  const delay=now.valueOf()-time;
  if(!Number.isFinite(time)||!Number.isFinite(input.bid)||!Number.isFinite(input.ask)
    ||input.bid<=0||input.ask<=input.bid
    ||(input.ask-input.bid)/input.ask>0.002
    ||delay< -30_000||delay>120_000){
    throw Error("Quote broker harus bid < ask, spread maks. 0,20%, dan diamati dalam 120 detik terakhir.");
  }
  return {
    source:"USER_ENTERED_BROKER_UNVERIFIED",
    providerSymbol:"BROKER_XAUUSD",
    asOf:new Date(time).toISOString(),fetchedAt:now.toISOString(),
    last:(input.bid+input.ask)/2,bid:input.bid,ask:input.ask,
    delayNotice:"Bid/ask pengguna, belum ada koneksi broker untuk memverifikasi timestamp, spread atau kebenaran harganya.",
  };
}
/**
 * True LIMIT-order semantics: bearish RETEST SELL above latest ask; bullish
 * RETEST BUY below latest bid. Uses confirmed H1 pivot levels, never an
 * arbitrary +$9 or -$6 offset, old EOD breakout or guessed TradingView price.
 */
export function analyzeGoldRetest(
  bars:Candle[],quote:GoldQuoteSnapshot,now:Date=new Date(),
):GoldRetestPlan{
  if(!Number.isFinite(now.valueOf()))throw Error("Waktu analisis tidak valid.");
  const indicators=calculateIndicators(bars);
  const last=bars.at(-1);
  const price=quote.last;
  const reasons:string[]=[];
  const bare:GoldRetestPlan={
    version:"XAUUSD_H1_RETEST_V1",
    dataSource:"EODHD_INTRADAY_H1",
    priceSource:quote.source,
    referencePrice:price,priceAsOf:quote.asOf,
    lastCompletedH1:last?.time??"",
    action:"NO_AUTOMATED_ORDER",
    decision:"WAIT",orderType:null,status:"WAIT",
    entry:null,stopLoss:null,takeProfit1:null,takeProfit2:null,
    riskPerOunce:null,rewardRisk1:null,rewardRisk2:null,
    distanceFromReferenceUsd:null,distanceFromReferencePercent:null,
    evidence:{ema20:indicators.ema20,ema50:indicators.ema50,
      rsi14:indicators.rsi14,atr14:indicators.atr14,
      support:null,resistance:null,sourceForTp2:"NONE"},
    reasons,
    expiresAt:new Date(now.getTime()+2*60_000).toISOString(),
    warnings:[
      "H1 swing/EMA/RSI/ATR adalah model teknikal yang belum terbukti memiliki win rate; level belum disesuaikan minimum stop-level, digits, swap atau margin broker.",
      "Referensi EODHD live-delayed bukan harga broker live. Angka limit tidak menjamin order diterima/terisi.",
      "Jangan tempatkan order tanpa memeriksa kalender berita dan bid/ask broker sesaat sebelum entry.",
    ],
  };
  if(!last||bars.length<70||!Number.isFinite(price)||price<=0||
    !Number.isFinite(quote.bid??price)||!Number.isFinite(quote.ask??price)){
    reasons.push("Riwayat H1 atau quote tidak lengkap.");
    return bare;
  }
  const quoteAge=now.valueOf()-Date.parse(quote.asOf);
  const candleAge=now.valueOf()-(last.epoch+3600000);
  if(quoteAge< -30000||quoteAge>180000||candleAge<0||candleAge>3*3600000){
    reasons.push("Timestamp quote/H1 kedaluwarsa: tidak boleh menerbitkan level entry.");
    return bare;
  }
  if(Math.abs(price/last.close-1)>0.008){
    reasons.push("Harga terbaru berbeda lebih dari 0,8% dari close H1: harga kemungkinan tidak sinkron atau volatilitas berita.");
    return bare;
  }
  const {ema20,ema50,rsi14,atr14}=indicators;
  if(ema20===null||ema50===null||rsi14===null||atr14===null||atr14<=0
    ||atr14/price>0.03){
    reasons.push("EMA20/50, RSI14 dan ATR14 H1 tidak lengkap atau volatilitas terlalu ekstrem.");
    return bare;
  }
  const bearish=last.close<ema20&&ema20<ema50&&rsi14>=24&&rsi14<=52;
  const bullish=last.close>ema20&&ema20>ema50&&rsi14>=48&&rsi14<=76;
  if(!bearish&&!bullish){
    reasons.push("EMA20/50, close H1 dan RSI tidak cukup searah untuk retest BUY/SELL.");
    return bare;
  }
  const lookback=bars.slice(-90);
  const highs=pivot(lookback,"HIGH");
  const lows=pivot(lookback,"LOW");
  const ask=quote.ask??price,bid=quote.bid??price;
  const sell=bearish;
  const smallest=Math.max(atr14*0.08,0.05);
  const maxDistance=Math.min(price*.01,atr14*1.5);
  const candidates=(sell?highs:lows)
    .filter(p=>sell?p>ask+smallest&&p<ask+maxDistance:
      p<bid-smallest&&p>bid-maxDistance)
    .sort((a,b)=>Math.abs(a-price)-Math.abs(b-price));
  const target=candidates[0];
  if(target===undefined){
    reasons.push(sell
      ?"Tidak ditemukan resistance pivot terkonfirmasi dekat/di atas ask (maks. 1% dan 1,5×ATR)."
      :"Tidak ditemukan support pivot terkonfirmasi dekat/di bawah bid (maks. 1% dan 1,5×ATR).");
    return bare;
  }
  const supportLevels=lows.filter(p=>p<bid).sort((a,b)=>b-a);
  const resistanceLevels=highs.filter(p=>p>ask).sort((a,b)=>a-b);
  const primary=(sell?supportLevels:resistanceLevels)[0];
  if(primary===undefined){
    reasons.push("Target TP1 tidak didukung swing high/low terkonfirmasi terbaru.");
    return bare;
  }
  const spread=ask-bid;
  const stopOffset=Math.max(atr14*.4,spread*3,.5);
  const entry=round(target);
  const stop=round(sell?entry+stopOffset:entry-stopOffset);
  const tp1=round(primary);
  const risk=Math.abs(stop-entry);
  const reward=Math.abs(tp1-entry);
  if(entry<=0||stop<=0||tp1<=0||risk<=0||reward/risk<1.2
    ||(sell?!(stop>entry&&entry>ask&&tp1<bid):
      !(stop<entry&&entry<bid&&tp1>ask))){
    reasons.push("Swing TP1/SL tidak menghasilkan minimal 1,2R setelah retest, atau struktur harga tidak masuk akal.");
    return bare;
  }
  // Compare at the SAME displayed precision. Raw pivot can be 3773.366
  // while rounded TP1 is 3773.37, otherwise the identical pivot gets
  // selected again as TP2 and incorrectly rejects a valid SELL.
  const second=(sell?supportLevels.filter(x=>round(x)<tp1):
    resistanceLevels.filter(x=>round(x)>tp1))[0];
  const tp2=round(second??(sell?entry-Math.max(2.4*risk,1.6*atr14):
    entry+Math.max(2.4*risk,1.6*atr14)));
  if(tp2<=0||!(sell?tp2<tp1:tp2>tp1)){
    reasons.push("TP2 lanjutan tidak valid.");
    return bare;
  }
  const direction=sell?"SELL":"BUY";
  bare.decision=direction;
  bare.orderType=sell?"SELL_LIMIT":"BUY_LIMIT";
  bare.entry=entry;
  bare.stopLoss=stop;
  bare.takeProfit1=tp1;
  bare.takeProfit2=tp2;
  bare.riskPerOunce=round(risk);
  bare.rewardRisk1=round(reward/risk);
  bare.rewardRisk2=round(Math.abs(tp2-entry)/risk);
  bare.distanceFromReferenceUsd=round(Math.abs(entry-price));
  bare.distanceFromReferencePercent=round(Math.abs(entry/price-1)*100);
  bare.evidence.support=sell?tp1:entry;
  bare.evidence.resistance=sell?entry:tp1;
  bare.evidence.sourceForTp2=second===undefined?"ATR_EXTENSION":"SWING_LEVEL";
  bare.status=quote.source==="USER_ENTERED_BROKER_UNVERIFIED"
    ?"MANUAL_REVIEW_REQUIRED":"INDICATIVE_ONLY";
  reasons.push(sell
    ?"H1 bearish: close < EMA20 < EMA50; RSI bearish; Sell Limit pada pivot resistance terdekat di atas ask."
    :"H1 bullish: close > EMA20 > EMA50; RSI bullish; Buy Limit pada pivot support terdekat di bawah bid.");
  reasons.push("Entry diturunkan dari pivot 2 kiri + 2 kanan pada H1, bukan harga EOD lama.");
  if(second===undefined)reasons.push("TP2 menggunakan proyeksi ATR, bukan swing historis langsung.");
  return bare;
}
