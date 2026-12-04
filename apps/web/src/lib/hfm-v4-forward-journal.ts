/**
 * Client-only, per-authenticated-user V4 paper signal ledger.
 * This is NOT a brokerage verified fills log. It preserves all signals
 * while the page is open and the opted-in tracker can see the live bridge.
 * Returns WIN/LOSS only when user supplies a simulated/actual exit price.
 */
import {
  HFM_V4_VERSION,type V4PaperSignal,
} from "./hfm-v4-paper-signal.ts";

export type HfmV4PaperOutcome="PENDING"|"SKIPPED"|"REVIEWED";
export type HfmV4ForwardEntry={
  id:string;strategy:typeof HFM_V4_VERSION;symbol:"XAUUSDc";
  capturedAt:string;quoteAt:string;candleAt:string;
  side:"BUY"|"SELL";entry:number;stopLoss:number;takeProfit:number;
  spread:number;plannedRr:number;
  outcome:HfmV4PaperOutcome;exitPrice?:number;reviewedAt?:string;
  pnlR?:number;
  // Research observation only; separate from self-reported broker/demo results.
  lastObservedQuoteAt?:string;
  monitoringGap?:boolean;
  levelTouch?:{kind:"TP"|"SL";at:string;quotePrice:number;gapDetected:boolean};
};
export type HfmV4ForwardStats={
  signals:number;pending:number;skipped:number;reviewed:number;
  wins:number;losses:number;breakeven:number;winRate:number|null;
  netR:number;meanR:number|null;
  profitFactor:number|null;maxDrawdownR:number;
};
const validTime=(t:unknown):t is string=>typeof t==="string"&&
  t.length<=35&&Number.isFinite(Date.parse(t));
export function v4StorageKey(userId:string){
  if(!/^[0-9a-f-]{20,50}$/i.test(userId))
    throw Error("Identitas login tidak valid untuk penyimpanan jurnal.");
  return "market-intel:hfm-v4-paper-forward:daytime-v3:"+userId;
}
export function createV4ForwardEntry(
  signal:V4PaperSignal,capturedAt:Date,
):HfmV4ForwardEntry|null{
  if(signal.version!==HFM_V4_VERSION||signal.status!=="PAPER_SIGNAL"||
     !signal.side||!signal.candleAt||!signal.quoteAt||
     signal.entry===null||signal.stopLoss===null||
     signal.takeProfit===null||signal.quoteSpread===null||
     signal.plannedRr===null||!Number.isFinite(capturedAt.getTime())||
     !validTime(signal.quoteAt)||!validTime(signal.candleAt)||
     Math.abs(capturedAt.getTime()-Date.parse(signal.quoteAt))>15000||
     (signal.side==="BUY"
       ?!(signal.stopLoss<signal.entry&&signal.takeProfit>signal.entry)
       :!(signal.stopLoss>signal.entry&&signal.takeProfit<signal.entry))){
    return null;
  }
  return {
    id:HFM_V4_VERSION+"|"+signal.candleAt+"|"+signal.side,
    strategy:HFM_V4_VERSION,symbol:"XAUUSDc",
    capturedAt:capturedAt.toISOString(),
    quoteAt:signal.quoteAt,candleAt:signal.candleAt,side:signal.side,
    entry:signal.entry,stopLoss:signal.stopLoss,
    takeProfit:signal.takeProfit,spread:signal.quoteSpread,
    plannedRr:signal.plannedRr,outcome:"PENDING",
  };
}
export function appendV4ForwardEntry(
  previous:HfmV4ForwardEntry[],candidate:HfmV4ForwardEntry|null,
):HfmV4ForwardEntry[]{
  if(!candidate||previous.some(x=>x.id===candidate.id)||
     previous.length>=5000)return previous;
  return [...previous,candidate];
}
export function reviewV4ForwardEntry(
  entries:HfmV4ForwardEntry[],id:string,
  review:{outcome:"SKIPPED"}|{outcome:"REVIEWED";exitPrice:number},
  reviewedAt:Date,
):HfmV4ForwardEntry[]{
  if(!Number.isFinite(reviewedAt.getTime()))return entries;
  return entries.map(x=>{
    if(x.id!==id||x.outcome!=="PENDING")return x; // locked once reviewed
    if(reviewedAt.getTime()<Date.parse(x.capturedAt)+60000)return x;
    if(review.outcome==="SKIPPED")
      return {...x,outcome:"SKIPPED",reviewedAt:reviewedAt.toISOString()};
    const price=review.exitPrice,dist=Math.abs(x.entry-x.stopLoss);
    if(!Number.isFinite(price)||price<=0||dist<=0||dist>10000)return x;
    const pnlR=(x.side==="BUY"?price-x.entry:x.entry-price)/dist;
    if(!Number.isFinite(pnlR)||Math.abs(pnlR)>100)return x;
    return {...x,outcome:"REVIEWED",exitPrice:price,
      reviewedAt:reviewedAt.toISOString(),pnlR};
  });
}
export function v4ForwardStats(entries:HfmV4ForwardEntry[]):HfmV4ForwardStats{
  let wins=0,losses=0,breakeven=0,netR=0,pending=0,skipped=0,reviewed=0;
  let positiveR=0,negativeR=0,peak=0,maxDrawdownR=0;
  for(const x of entries){
    if(x.outcome==="PENDING"){pending++;continue;}
    if(x.outcome==="SKIPPED"){skipped++;continue;}
    if(x.pnlR===undefined||!Number.isFinite(x.pnlR))continue;
    reviewed++;netR+=x.pnlR;
    peak=Math.max(peak,netR);
    maxDrawdownR=Math.max(maxDrawdownR,peak-netR);
    if(x.pnlR>1e-6){wins++;positiveR+=x.pnlR;}
    else if(x.pnlR< -1e-6){losses++;negativeR-=x.pnlR;}
    else breakeven++;
  }
  return {
    signals:entries.length,pending,skipped,reviewed,
    wins,losses,breakeven,netR,
    winRate:reviewed?wins/reviewed:null,
    meanR:reviewed?netR/reviewed:null,
    profitFactor:negativeR>0?positiveR/negativeR:null,
    maxDrawdownR,
  };
}
export function readV4ForwardRecords(raw:string|null):HfmV4ForwardEntry[]{
  if(!raw)return [];
  try{
    const parsed:unknown=JSON.parse(raw);
    if(!Array.isArray(parsed))return [];
    const entries:HfmV4ForwardEntry[]=[];
    const seen=new Set<string>();
    for(const x of parsed.slice(0,5000)){
      if(!x||typeof x!=="object")continue;
      const r=x as Record<string,unknown>;
      if(r.strategy!==HFM_V4_VERSION||r.symbol!=="XAUUSDc"||
         (r.side!=="BUY"&&r.side!=="SELL")||
         !validTime(r.capturedAt)||!validTime(r.quoteAt)||
         !validTime(r.candleAt)||typeof r.entry!=="number"||
         typeof r.stopLoss!=="number"||typeof r.takeProfit!=="number"||
         !Number.isFinite(r.entry)||!Number.isFinite(r.stopLoss)||
         !Number.isFinite(r.takeProfit)||r.entry<=0||
         (r.outcome!=="PENDING"&&r.outcome!=="REVIEWED"&&r.outcome!=="SKIPPED"))
        continue;
      const id=HFM_V4_VERSION+"|"+r.candleAt+"|"+r.side;
      if(seen.has(id))continue;
      seen.add(id);
      const candidate:HfmV4ForwardEntry={
        id,strategy:HFM_V4_VERSION,symbol:"XAUUSDc",
        capturedAt:r.capturedAt,quoteAt:r.quoteAt,candleAt:r.candleAt,
        side:r.side,entry:r.entry,stopLoss:r.stopLoss,
        takeProfit:r.takeProfit,
        spread:typeof r.spread==="number"&&Number.isFinite(r.spread)?r.spread:0,
        plannedRr:typeof r.plannedRr==="number"&&Number.isFinite(r.plannedRr)
          ?r.plannedRr:2,outcome:r.outcome,
      };
      if(r.outcome==="REVIEWED"&&typeof r.exitPrice==="number"&&
         Number.isFinite(r.exitPrice)&&r.exitPrice>0&&
         validTime(r.reviewedAt)){
        const risk=Math.abs(candidate.entry-candidate.stopLoss);
        if(risk<=0)continue;
        candidate.exitPrice=r.exitPrice;
        candidate.pnlR=(candidate.side==="BUY"
          ?r.exitPrice-candidate.entry:candidate.entry-r.exitPrice)/risk;
        candidate.reviewedAt=r.reviewedAt;
      }else if(r.outcome==="REVIEWED")continue;
      else if(r.outcome==="SKIPPED"&&validTime(r.reviewedAt))
        candidate.reviewedAt=r.reviewedAt;
      // Preserve a validated sampled-price observation, without changing
      // the manual review status or turning an observation into a win.
      if(validTime(r.lastObservedQuoteAt)&&
         Date.parse(r.lastObservedQuoteAt)>=Date.parse(r.quoteAt))
        candidate.lastObservedQuoteAt=r.lastObservedQuoteAt;
      if(r.monitoringGap===true)candidate.monitoringGap=true;
      if(r.levelTouch&&typeof r.levelTouch==="object"){
        const t=r.levelTouch as Record<string,unknown>;
        if((t.kind==="TP"||t.kind==="SL")&&validTime(t.at)&&
           Date.parse(t.at)>Date.parse(r.quoteAt)&&
           typeof t.quotePrice==="number"&&Number.isFinite(t.quotePrice)&&
           t.quotePrice>0&&typeof t.gapDetected==="boolean"){
          // Ensure a tampered/invalid level-touch quote cannot inflate counts.
          const reached=candidate.side==="BUY"
            ?(t.kind==="TP"?t.quotePrice>=candidate.takeProfit:
              t.quotePrice<=candidate.stopLoss)
            :(t.kind==="TP"?t.quotePrice<=candidate.takeProfit:
              t.quotePrice>=candidate.stopLoss);
          if(reached)candidate.levelTouch={
            kind:t.kind,at:t.at,quotePrice:t.quotePrice,
            gapDetected:t.gapDetected,
          };
        }
      }
      entries.push(candidate);
    }
    return entries;
  }catch{return [];}
}
