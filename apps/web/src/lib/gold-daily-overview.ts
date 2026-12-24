/**
 * Combines the existing three HFM Entry Zone Radar observations with six
 * TikTok strategy watch states. WATCH is NOT evidence of trading edge.
 * No signal frequency target, probability estimate, order or broker action.
 *
 * Real 5-year HFM pilot found negative net expectancy for ORB15, FVG5 and
 * M30 BUY; matching directions cannot override that evidence.
 */
import type {GoldEntryZoneRadar,RadarZone} from "./hfm-entry-zone-radar.ts";
import type {GoldMultiStrategyDecision,GoldOpportunity} from "./gold-multi-strategy-decision.ts";
export type CompactWatch={
  id:string;source:"RADAR"|"TIKTOK";side:"BUY"|"SELL";
  name:string;phase:"AT_ZONE"|"PATTERN_OBSERVED"|"WAIT_PULLBACK"|"WAIT_BREAKOUT"|"PENDING_BREAKOUT";
  entryLow:number;entryHigh:number;entryReference:number;
  stopLoss:number;tp1:number|null;tp2:number|null;tp3:number|null;
  distance:number;supportingIds:string[];explanation:string;
  tradeReady:false;
};
export type GoldDailyOverview={
  version:"GOLD_DAILY_OVERVIEW_V1";
  state:"WAIT_DATA"|"WAIT_NEWS"|"WAIT_TREND"|"WATCH_ONLY";
  finalEntry:"WAIT";primary:CompactWatch|null;
  alternatives:CompactWatch[];visibleCount:number;
  strategyWatchCount:number;bullWatchCount:number;bearWatchCount:number;
  conflictingCount:number;reason:string;profitProbability:null;
  tradeReady:false;automaticOrders:false;
};
const finite=(n:number|null|undefined):n is number=>
  n!==undefined&&n!==null&&Number.isFinite(n)&&n>0;
const permitted=(z:RadarZone)=>
  z.stage==="AT_ZONE"||z.stage==="WAIT_PULLBACK"||z.stage==="WAIT_BREAKOUT";
const rank=(p:CompactWatch["phase"])=>
  p==="PATTERN_OBSERVED"?0:p==="AT_ZONE"?1:
    p==="WAIT_PULLBACK"?2:p==="WAIT_BREAKOUT"?3:4;
export function combineGoldDailyOverview(
  radar:GoldEntryZoneRadar,strategy:GoldMultiStrategyDecision,
):GoldDailyOverview{
  const blank:GoldDailyOverview={
    version:"GOLD_DAILY_OVERVIEW_V1",state:"WAIT_DATA",finalEntry:"WAIT",
    primary:null,alternatives:[],visibleCount:0,
    strategyWatchCount:0,bullWatchCount:0,bearWatchCount:0,
    conflictingCount:0,reason:"Menunggu feed broker HFM yang valid.",
    profitProbability:null,tradeReady:false,automaticOrders:false,
  };
  if(radar.phase==="WAIT_DATA"||strategy.phase==="WAIT_DATA")
    return {...blank,reason:"Feed HFM harus LIVE dan candle telah selesai sebelum zona dipublikasikan."};
  if(!radar.newsClear||radar.phase==="WAIT_NEWS"||
    strategy.phase==="WAIT_NEWS")
    return {...blank,state:"WAIT_NEWS",reason:"News high-impact atau kalender belum aman; zona entry ditahan."};
  const candidates=strategy.opportunities.filter(o=>
    o.stage==="CONFIRMED_WATCH"||o.stage==="PENDING_BREAKOUT");
  const bullWatchCount=candidates.filter(o=>o.side==="BUY").length;
  const bearWatchCount=candidates.filter(o=>o.side==="SELL").length;
  const strategyWatchCount=new Set(candidates.map(o=>o.strategyId)).size;
  const aligned=radar.bias==="BULLISH"?"BUY":
    radar.bias==="BEARISH"?"SELL":null;
  if(radar.phase!=="WATCHING"||!aligned)
    return {...blank,state:"WAIT_TREND",
      strategyWatchCount,bullWatchCount,bearWatchCount,
      reason:"Arah H1/M15 belum sejalan. Enam strategi tetap dipantau, tetapi tidak dijadikan entry."};
  const other=candidates.filter(o=>o.side!==aligned);
  const quote=aligned==="BUY"?radar.ask:radar.bid;
  if(!finite(quote))return blank;
  const maxDistance=Math.max(12,quote*.005); // Watch near broker only, not % confidence
  const support=[...new Set(candidates.filter(o=>o.side===aligned)
    .map(o=>o.strategyId))];
  const items:CompactWatch[]=[];
  for(const z of radar.zones){
    if(z.side!==aligned||!permitted(z)||!finite(z.entryLow)||
       !finite(z.entryHigh)||z.entryLow>z.entryHigh||
       !finite(z.stopLoss)||z.distanceUsd>maxDistance)continue;
    if((aligned==="BUY"?z.stopLoss>=z.entryHigh:z.stopLoss<=z.entryLow))continue;
    items.push({
      id:"radar-"+z.id,source:"RADAR",side:z.side,name:z.label,
      phase:z.stage==="AT_ZONE"?"AT_ZONE":
        z.stage==="WAIT_PULLBACK"?"WAIT_PULLBACK":"WAIT_BREAKOUT",
      entryLow:z.entryLow,entryHigh:z.entryHigh,
      entryReference:z.referenceEntry,stopLoss:z.stopLoss,
      tp1:z.tp1,tp2:z.tp2,tp3:z.tp3,distance:z.distanceUsd,
      supportingIds:support,explanation:z.reason,tradeReady:false,
    });
  }
  for(const o of candidates){
    if(o.side!==aligned||!finite(o.entry)||!finite(o.stopLoss)||
       (aligned==="BUY"?o.stopLoss>=o.entry:o.stopLoss<=o.entry))continue;
    const distance=Math.abs(o.entry-quote);
    if(distance>maxDistance)continue;
    const maxDrawdownRatio=radar.spread??0;
    if(finite(maxDrawdownRatio)&&finite(o.spreadPctOfRisk)&&
      o.spreadPctOfRisk>20)continue;
    if(o.takeProfit!==null&&(!finite(o.takeProfit)||
       (aligned==="BUY"?o.takeProfit<=o.entry:o.takeProfit>=o.entry)))continue;
    // No fixed TP is invented for time-exit-only opening ranges.
    items.push({
      id:"strategy-"+o.strategyId+"-"+o.side,source:"TIKTOK",side:o.side,
      name:o.title,
      phase:o.stage==="CONFIRMED_WATCH"?"PATTERN_OBSERVED":"PENDING_BREAKOUT",
      entryLow:o.entry,entryHigh:o.entry,entryReference:o.entry,
      stopLoss:o.stopLoss,tp1:o.takeProfit,tp2:null,tp3:null,
      distance:Math.round(distance*100)/100,
      supportingIds:support.filter(id=>id!==o.strategyId),
      explanation:o.stage==="CONFIRMED_WATCH"
        ?"Pola candle historis terpantau; belum terverifikasi menghasilkan keuntungan."
        :"Harga trigger belum terjadi; level ini bukan order pending yang terpasang.",
      tradeReady:false,
    });
  }
  items.sort((a,b)=>rank(a.phase)-rank(b.phase)||
    a.distance-b.distance||a.id.localeCompare(b.id));
  const [primary,...alternatives]=items;
  return {
    ...blank,state:"WATCH_ONLY",primary:primary??null,
    alternatives:alternatives.slice(0,2),
    visibleCount:Math.min(items.length,3),
    strategyWatchCount,bullWatchCount,bearWatchCount,
    conflictingCount:other.length,
    reason:items.length
      ?"Zona dekat harga aktual telah dihitung. "+support.length+
        " strategi lama memantau arah yang sama; ini BUKAN probabilitas kemenangan."
      :"Belum ada zona yang aman dan dekat harga aktual. Menunggu candle berikutnya.",
  };
}
