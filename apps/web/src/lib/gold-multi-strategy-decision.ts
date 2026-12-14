/**
 * Six-strategy XAUUSD read-only opportunity analyzer.
 * This DOES NOT weight TikTok strategy votes as statistical probability.
 * Closed-candle setup, source freshness, news blackout, quote/spread and
 * proposed stop/target are distinct prerequisites. No live approval or orders.
 */
import type {HfmMt5Snapshot} from "./hfm-mt5-bridge.ts";
import type {TikTokSetup} from "./gold-tiktok-strategies.ts";

export type GoldOpportunity={
  strategyId:TikTokSetup["id"];title:string;side:"BUY"|"SELL";
  stage:"CONFIRMED_WATCH"|"PENDING_BREAKOUT"|"RISK_BLOCKED"|"INFORMATIONAL";
  orderAssumption:"NEXT_BAR_MARKET"|"PENDING_STOP"|"NONE";
  entry:number|null;stopLoss:number|null;takeProfit:number|null;
  rewardRisk:number|null;spreadPctOfRisk:number|null;
  distanceToTrigger:number|null;
  blockers:string[];reasons:string[];tradeReady:false;
};
export type GoldMultiStrategyDecision={
  version:"GOLD_MULTI_STRATEGY_RESEARCH_V1";
  symbol:"XAUUSDc";summary:"BUY_WATCH"|"SELL_WATCH"|"DUAL_WATCH"|"WAIT";
  phase:"WATCH_ONLY"|"WAIT_DATA"|"WAIT_NEWS"|"WAIT_RISK"|"WAIT_SETUP";
  primary:GoldOpportunity|null;
  opportunities:GoldOpportunity[];
  compatibleCount:number;buyCount:number;sellCount:number;
  observedStrategies:number;newsVerified:boolean;
  reason:string;confidence:"NOT_ESTIMATED";
  finalTradeDecision:"WAIT";tradeReady:false;automaticOrders:false;
};
const isFinitePositive=(n:number|null):n is number=>
  n!==null&&Number.isFinite(n)&&n>0;
const round=(v:number)=>Math.round(v*100)/100;
const selected=(t:TikTokSetup,side:"BUY"|"SELL")=>({
  entry:side==="BUY"?t.buy:t.sell,
  sl:side==="BUY"?t.slBuy:t.slSell,
  tp:side==="BUY"?t.tpBuy:t.tpSell,
});
function analyzeSide(t:TikTokSetup,side:"BUY"|"SELL",
  s:HfmMt5Snapshot):GoldOpportunity{
  const {entry,sl,tp}=selected(t,side),spec=s.specification!,quote=s.quote!;
  const isFvg=t.id==="NY_M5_FVG";
  const informational=t.id==="SMA20_60_M15";
  const status:GoldOpportunity={
    strategyId:t.id,title:t.title,side,stage:"INFORMATIONAL",
    orderAssumption:informational?"NONE":isFvg?"NEXT_BAR_MARKET":"PENDING_STOP",
    entry,stopLoss:sl,takeProfit:tp,rewardRisk:null,
    spreadPctOfRisk:null,distanceToTrigger:null,blockers:[],
    reasons:[],tradeReady:false,
  };
  if(informational){
    status.reasons.push("SMA20/60 hanya penunjuk tren; tidak memiliki SL/TP dan bukan order.");
    return status;
  }
  if(!isFinitePositive(entry)||!isFinitePositive(sl)||
     (side==="BUY"?sl>=entry:sl<=entry)){
    status.blockers.push("Entry atau Stop Loss belum tervalidasi.");
    status.stage="RISK_BLOCKED";return status;
  }
  const risk=Math.abs(entry-sl),spread=quote.spread,reference=side==="BUY"?quote.ask:quote.bid;
  if(!Number.isFinite(spread)||spread<0||!isFinitePositive(reference)||
     !isFinitePositive(spec.tickSize)){
    status.blockers.push("Spesifikasi broker atau kuotasi belum valid.");
    status.stage="RISK_BLOCKED";return status;
  }
  status.spreadPctOfRisk=round(spread/risk*100);
  status.distanceToTrigger=round(Math.abs(entry-reference));
  if(risk<Math.max(spec.tickSize*5,spec.minimumStopDistancePrice+spec.tickSize,spread*4))
    status.blockers.push("Jarak stop terlalu kecil dibanding spread atau minimum broker.");
  if(!isFvg){
    const distance=side==="BUY"?entry-quote.ask:quote.bid-entry;
    if(distance<spec.minimumStopDistancePrice+spec.tickSize-1e-8)
      status.blockers.push("Level pending sudah tersentuh atau terlalu dekat ke Bid/Ask.");
  }else if(Math.abs(entry-reference)>Math.max(spec.tickSize*2,spread*2)){
    status.blockers.push("Entry FVG tidak dekat harga broker saat ini.");
  }
  if(isFinitePositive(tp)){
    const reward=side==="BUY"?tp-entry:entry-tp;
    if(reward<=0)status.blockers.push("Take Profit tidak berada di arah yang benar.");
    else{
      status.rewardRisk=round(reward/risk);
      if(status.rewardRisk<1.5)
        status.blockers.push("Reward/Risk di bawah batas penelitian 1,5R.");
    }
  }else{
    status.reasons.push("Strategi menggunakan exit waktu dan tidak memiliki TP tetap; tidak boleh dibuatkan TP fiktif.");
  }
  if(status.spreadPctOfRisk>20)
    status.blockers.push("Spread menghabiskan lebih dari 20% jarak risiko awal.");
  status.stage=status.blockers.length>0?"RISK_BLOCKED":
    isFvg?"CONFIRMED_WATCH":"PENDING_BREAKOUT";
  if(status.stage==="CONFIRMED_WATCH")
    status.reasons.push("FVG tiga candle baru terlihat; hanya kandidat penelitian setelah candle tertutup.");
  else if(status.stage==="PENDING_BREAKOUT")
    status.reasons.push("Range teridentifikasi, tetapi breakout dan status order belum terkonfirmasi.");
  return status;
}
export function assessGoldMultiStrategyDecision(
  setups:TikTokSetup[],snapshot:HfmMt5Snapshot|null|undefined,
  sourceReady:boolean,newsVerifiedClear:boolean,now:Date=new Date(),
):GoldMultiStrategyDecision{
  if(!Number.isFinite(+now))throw Error("Jam evaluasi tidak valid.");
  const result:GoldMultiStrategyDecision={
    version:"GOLD_MULTI_STRATEGY_RESEARCH_V1",symbol:"XAUUSDc",
    summary:"WAIT",phase:"WAIT_SETUP",primary:null,opportunities:[],
    compatibleCount:0,buyCount:0,sellCount:0,observedStrategies:0,
    newsVerified:newsVerifiedClear,
    reason:"Belum ada setup valid untuk dirangkum.",
    confidence:"NOT_ESTIMATED",finalTradeDecision:"WAIT",
    tradeReady:false,automaticOrders:false,
  };
  if(!sourceReady||!snapshot?.quote||!snapshot.specification||
     snapshot.status!=="LIVE"||!snapshot.brokerVerified||
     !Number.isFinite(Date.parse(snapshot.generatedAt))||
     Math.abs(+now-Date.parse(snapshot.generatedAt))>15000||
     !Number.isFinite(Date.parse(snapshot.quote.tickAt))||
     +now-Date.parse(snapshot.quote.tickAt)>15000||
     Date.parse(snapshot.quote.tickAt)>+now+5000){
    return {...result,phase:"WAIT_DATA",
      reason:"Data HFM XAUUSDc belum LIVE dan terverifikasi; seluruh rekomendasi ditahan."};
  }
  if(!newsVerifiedClear){
    return {...result,phase:"WAIT_NEWS",
      reason:"Blackout high-impact atau kalender makro belum terverifikasi: tidak mempromosikan setup."};
  }
  const seen=new Set<string>();
  for(const t of setups){
    if(seen.has(t.id))continue;
    seen.add(t.id);
    if(t.status==="WAIT")continue;
    result.observedStrategies++;
    if(t.status==="BUY_WATCH"||t.status==="BOTH_WATCH")
      result.opportunities.push(analyzeSide(t,"BUY",snapshot));
    if(t.status==="SELL_WATCH"||t.status==="BOTH_WATCH")
      result.opportunities.push(analyzeSide(t,"SELL",snapshot));
  }
  const candidates=result.opportunities.filter(o=>
    o.stage==="CONFIRMED_WATCH"||o.stage==="PENDING_BREAKOUT");
  result.compatibleCount=candidates.length;
  result.buyCount=candidates.filter(o=>o.side==="BUY").length;
  result.sellCount=candidates.filter(o=>o.side==="SELL").length;
  // Confirmed FVG goes ahead of pending stops. No coin-flip direction
  // selection from OCO pairs or from an EMA-only regime.
  const direct=candidates.filter(o=>o.stage==="CONFIRMED_WATCH"&&
    o.takeProfit!==null&&o.rewardRisk!==null);
  if(direct.length){
    const sides=new Set(direct.map(o=>o.side));
    if(sides.size===1){
      result.primary=direct.slice().sort((a,b)=>
        (a.spreadPctOfRisk??Infinity)-(b.spreadPctOfRisk??Infinity))[0];
      result.summary=result.primary.side==="BUY"?"BUY_WATCH":"SELL_WATCH";
      result.phase="WATCH_ONLY";
      result.reason="Pola FVG terkonfirmasi dan batas dasar risiko lolos. "+
        "Belum ada bukti edge out-of-sample dan belum ada izin entry.";
    }else{
      result.summary="DUAL_WATCH";result.phase="WAIT_RISK";
      result.reason="Kandidat arah BUY dan SELL sama-sama terkonfirmasi; konflik belum teratasi.";
    }
  }else if(candidates.length){
    result.summary=result.buyCount&&result.sellCount?"DUAL_WATCH":
      result.buyCount?"BUY_WATCH":"SELL_WATCH";
    result.phase="WATCH_ONLY";
    result.reason="Terdapat level breakout yang masih MENUNGGU trigger. "+
      "Tidak ada konfirmasi order, fill, atau statistik strategi terverifikasi.";
  }else if(result.opportunities.some(o=>o.stage==="RISK_BLOCKED")){
    result.phase="WAIT_RISK";
    result.reason="Setup terdeteksi tetapi gagal pemeriksaan jarak SL, spread, harga atau reward/risk.";
  }else{
    result.reason="Belum ada setup dengan level valid; SMA20/60 hanya filter tren.";
  }
  return result;
}
