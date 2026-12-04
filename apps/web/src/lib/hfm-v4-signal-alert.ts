/**
 * Local-only V4 paper-signal alerts.
 * No broker execution or promises of successful trades.
 * Alert eligibility derives exclusively from an independently verified,
 * fresh V4 PAPER_SIGNAL. No WAIT or stale quote can trigger notification.
 */
import {HFM_V4_VERSION,type V4PaperSignal} from "./hfm-v4-paper-signal.ts";
import {v4StorageKey,type HfmV4ForwardEntry} from "./hfm-v4-forward-journal.ts";

export type V4SignalAlert={
  id:string;side:"BUY"|"SELL";entry:number;stopLoss:number;takeProfit:number;
  quoteAt:string;candleAt:string;
};
export function v4AlertStorageKey(userId:string){
  return v4StorageKey(userId)+":browser-alert-v1";
}
export function v4AlertLastSeenKey(userId:string){
  return v4AlertStorageKey(userId)+":last-signal";
}
export function v4SignalAlertCandidate(
  signal:V4PaperSignal,now:Date,
):V4SignalAlert|null{
  if(signal.version!==HFM_V4_VERSION||
     signal.status!=="PAPER_SIGNAL"||
     (signal.side!=="BUY"&&signal.side!=="SELL")||
     !signal.quoteAt||!signal.candleAt||
     signal.entry===null||signal.stopLoss===null||
     signal.takeProfit===null||
     !Number.isFinite(signal.entry)||!Number.isFinite(signal.stopLoss)||
     !Number.isFinite(signal.takeProfit)||
     signal.entry<=0||signal.stopLoss<=0||signal.takeProfit<=0)
    return null;
  const quoteMs=Date.parse(signal.quoteAt);
  const candleMs=Date.parse(signal.candleAt);
  const nowMs=now.getTime();
  if(!Number.isFinite(quoteMs)||!Number.isFinite(candleMs)||
     !Number.isFinite(nowMs)||nowMs-quoteMs>15000||
     nowMs-quoteMs< -5000||candleMs>nowMs||
     nowMs-candleMs>10*60_000)
    return null;
  if(signal.side==="BUY"
    ?!(signal.stopLoss<signal.entry&&signal.takeProfit>signal.entry)
    :!(signal.stopLoss>signal.entry&&signal.takeProfit<signal.entry))
    return null;
  return {
    id:HFM_V4_VERSION+"|"+signal.candleAt+"|"+signal.side,
    side:signal.side,entry:signal.entry,
    stopLoss:signal.stopLoss,takeProfit:signal.takeProfit,
    quoteAt:signal.quoteAt,candleAt:signal.candleAt,
  };
}
export function v4ShouldNotify(
  candidate:V4SignalAlert|null,enabled:boolean,lastSeen:string|null,
):boolean{
  return enabled&&candidate!==null&&candidate.id!==lastSeen;
}
export function v4LatestJournalSignal(
  entries:HfmV4ForwardEntry[],
):HfmV4ForwardEntry|null{
  if(entries.length===0)return null;
  return entries.reduce((latest,item)=>
    latest===null||Date.parse(item.capturedAt)>Date.parse(latest.capturedAt)
      ?item:latest,null as HfmV4ForwardEntry|null);
}
