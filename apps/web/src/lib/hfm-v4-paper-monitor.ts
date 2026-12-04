/**
 * Optional research-only observation of TP/SL levels on sampled HFM quotes.
 *
 * IMPORTANT:
 * - A sampled Bid/Ask touching a level is NOT proof of an order being filled.
 * - Between ~5-second browser polls, the price path may hit BOTH levels or neither.
 * - Never use observed touches to calculate broker trading win rate.
 * - Client-only; nothing runs when website/MT5/bridge is closed.
 */
import {inspectHfmMt5Snapshot,type HfmMt5Snapshot} from "./hfm-mt5-bridge.ts";
import type {HfmV4ForwardEntry} from "./hfm-v4-forward-journal.ts";

export type V4ObservedLevelStats={
  tpObserved:number;
  slObserved:number;
  withDataGap:number;
  withoutDataGap:number;
  stillPending:number;
};

export function observeV4PaperLevels(
  previous:HfmV4ForwardEntry[],
  snapshot:HfmMt5Snapshot|null|undefined,
  now:Date,
):HfmV4ForwardEntry[]{
  if(previous.length===0||!snapshot)return previous;
  const assessment=inspectHfmMt5Snapshot(snapshot,now);
  if(!assessment.dataReady||!assessment.snapshot?.quote)return previous;
  const {quote}=assessment.snapshot;
  const sampleMs=Date.parse(quote.tickAt);
  if(!Number.isFinite(sampleMs))return previous;
  let changed=false;
  const next=previous.map(record=>{
    if(record.outcome!=="PENDING"||record.levelTouch)return record;
    const last=record.lastObservedQuoteAt??record.quoteAt;
    const lastMs=Date.parse(last),capturedMs=Date.parse(record.capturedAt);
    if(!Number.isFinite(lastMs)||!Number.isFinite(capturedMs)||
       sampleMs<=lastMs||sampleMs<=capturedMs)return record;
    // A gap means level touches between polls are unknown (no fill inference).
    const gap=record.monitoringGap===true||sampleMs-lastMs>15000;
    const closePrice=record.side==="BUY"?quote.bid:quote.ask;
    if(!Number.isFinite(closePrice)||closePrice<=0)return record;
    const tp=record.side==="BUY"
      ?closePrice>=record.takeProfit:closePrice<=record.takeProfit;
    const sl=record.side==="BUY"
      ?closePrice<=record.stopLoss:closePrice>=record.stopLoss;
    changed=true;
    if(tp||sl){
      return {...record,lastObservedQuoteAt:quote.tickAt,monitoringGap:gap,
        levelTouch:{
          kind:tp?"TP" as const:"SL" as const,
          at:quote.tickAt,quotePrice:closePrice,gapDetected:gap,
        }};
    }
    return {...record,lastObservedQuoteAt:quote.tickAt,monitoringGap:gap};
  });
  return changed?next:previous;
}

export function v4ObservedLevelStats(
  entries:HfmV4ForwardEntry[],
):V4ObservedLevelStats{
  let tpObserved=0,slObserved=0,withDataGap=0,stillPending=0;
  for(const record of entries){
    if(!record.levelTouch){
      if(record.outcome==="PENDING")stillPending++;
      continue;
    }
    if(record.levelTouch.kind==="TP")tpObserved++;
    else slObserved++;
    if(record.levelTouch.gapDetected)withDataGap++;
  }
  return {
    tpObserved,slObserved,withDataGap,
    withoutDataGap:tpObserved+slObserved-withDataGap,stillPending,
  };
}
