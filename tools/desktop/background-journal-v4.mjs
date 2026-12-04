/**
 * Device-local observed PAPER signal log (not broker orders/fills).
 * This is deliberately separate from the user-account manual browser journal.
 * Never infer success, win rate, TP/SL fills, or account trading history.
 */
import {HFM_V4_VERSION} from "../../apps/web/src/lib/hfm-v4-paper-signal.ts";
import {
  V4_LEVEL_SAMPLE_GAP_MS,V4_MAX_RECORDED_QUOTE_SAMPLES,
} from "./background-observation-v4.mjs";

export const V4_BACKGROUND_LOG_SCHEMA="HFM_V4_BACKGROUND_PAPER_LOG_V1";
export const V4_BACKGROUND_LOG_MAX=500;
const iso=v=>typeof v==="string"&&v.length>=20&&v.length<=35&&
  Number.isFinite(Date.parse(v));
const price=v=>typeof v==="number"&&Number.isFinite(v)&&v>0;
function validRecord(r){
  if(r===null||typeof r!=="object"||Array.isArray(r))return false;
  if(r.version!==HFM_V4_VERSION||r.source!=="HFM_LIVE_PAPER_OBSERVATION"||
     (r.side!=="BUY"&&r.side!=="SELL")||
     !iso(r.quoteAt)||!iso(r.candleAt)||!iso(r.observedAt)||
     !price(r.entry)||!price(r.stopLoss)||!price(r.takeProfit)||
     typeof r.id!=="string"||r.id.length>160||
     r.id!==HFM_V4_VERSION+"|"+r.candleAt+"|"+r.side)
    return false;
  const diff=Date.parse(r.observedAt)-Date.parse(r.quoteAt);
  if(diff< -5000||diff>15000)return false;
  const levelsOk=r.side==="BUY"
    ?r.stopLoss<r.entry&&r.entry<r.takeProfit
    :r.takeProfit<r.entry&&r.entry<r.stopLoss;
  if(!levelsOk)return false;
  if(r.monitoringGap!==undefined&&typeof r.monitoringGap!=="boolean")
    return false;
  if(r.lastObservedQuoteAt!==undefined&&
     (!iso(r.lastObservedQuoteAt)||
      Date.parse(r.lastObservedQuoteAt)<=Date.parse(r.observedAt)))
    return false;
  const hasSamples=r.quoteSamples!==undefined;
  const hasGap=r.maxSampleGapMs!==undefined;
  if(hasSamples!==hasGap)return false;
  if(hasSamples){
    const observedSpan=Date.parse(r.lastObservedQuoteAt)-
      Date.parse(r.observedAt);
    if(!r.lastObservedQuoteAt||
       !Number.isSafeInteger(r.quoteSamples)||
       r.quoteSamples<1||r.quoteSamples>V4_MAX_RECORDED_QUOTE_SAMPLES||
       !Number.isSafeInteger(r.maxSampleGapMs)||
       r.maxSampleGapMs<1||r.maxSampleGapMs>observedSpan||
       (r.maxSampleGapMs>V4_LEVEL_SAMPLE_GAP_MS&&
        r.monitoringGap!==true))
      return false;
  }
  if(r.expiredAt!==undefined){
    if(!iso(r.expiredAt)||r.levelTouch!==undefined||
       r.lastObservedQuoteAt!==r.expiredAt)return false;
  }
  if(r.levelTouch!==undefined){
    const touch=r.levelTouch;
    if(!touch||typeof touch!=="object"||Array.isArray(touch)||
       (touch.kind!=="TP"&&touch.kind!=="SL")||
       !iso(touch.at)||!price(touch.quotePrice)||
       typeof touch.gapDetected!=="boolean"||
       touch.gapDetected!==(r.monitoringGap===true)||
       r.lastObservedQuoteAt!==touch.at)return false;
    const hit=r.side==="BUY"
      ?touch.kind==="TP"?touch.quotePrice>=r.takeProfit:
        touch.quotePrice<=r.stopLoss
      :touch.kind==="TP"?touch.quotePrice<=r.takeProfit:
        touch.quotePrice>=r.stopLoss;
    if(!hit)return false;
  }
  return true;
}

export function parseV4BackgroundLog(raw){
  if(typeof raw!=="string"||raw.length>350000)return [];
  try{
    const parsed=JSON.parse(raw);
    if(!parsed||parsed.schema!==V4_BACKGROUND_LOG_SCHEMA||
       !Array.isArray(parsed.events)||parsed.events.length>V4_BACKGROUND_LOG_MAX)
      return [];
    const seen=new Set();
    const events=[];
    for(const item of parsed.events){
      if(!validRecord(item)||seen.has(item.id))continue;
      seen.add(item.id);
      events.push({
        id:item.id,version:item.version,source:item.source,
        side:item.side,entry:item.entry,
        stopLoss:item.stopLoss,takeProfit:item.takeProfit,
        quoteAt:item.quoteAt,candleAt:item.candleAt,observedAt:item.observedAt,
        ...(item.lastObservedQuoteAt!==undefined
          ?{lastObservedQuoteAt:item.lastObservedQuoteAt}:{}),
        ...(item.monitoringGap!==undefined
          ?{monitoringGap:item.monitoringGap}:{}),
        ...(item.quoteSamples!==undefined
          ?{quoteSamples:item.quoteSamples,
            maxSampleGapMs:item.maxSampleGapMs}:{}),
        ...(item.levelTouch!==undefined
          ?{levelTouch:{
            kind:item.levelTouch.kind,at:item.levelTouch.at,
            quotePrice:item.levelTouch.quotePrice,
            gapDetected:item.levelTouch.gapDetected,
          }}:{}),
        ...(item.expiredAt!==undefined?{expiredAt:item.expiredAt}:{}),
      });
    }
    return events;
  }catch{return [];}
}

export function shouldLogV4BackgroundSignal(candidate,state){
  if(!state?.enabled||!candidate||candidate.id===state.lastSeenId)return false;
  const validStart=Number.isFinite(state.enabledAtMs)
    ?state.enabledAtMs:Number.POSITIVE_INFINITY;
  // Baseline an old signal instead of saving it as a new observation.
  return typeof state.lastSeenId==="string"||
    Date.parse(candidate.candleAt)>=validStart;
}

export function appendV4BackgroundLog(current,candidate,observedAt){
  if(!candidate||!iso(candidate.quoteAt)||!iso(candidate.candleAt)||
    !iso(observedAt)||current.some(e=>e.id===candidate.id))
    return {events:current,added:false};
  const record={
    id:candidate.id,version:HFM_V4_VERSION,
    source:"HFM_LIVE_PAPER_OBSERVATION",
    side:candidate.side,entry:candidate.entry,
    stopLoss:candidate.stopLoss,takeProfit:candidate.takeProfit,
    quoteAt:candidate.quoteAt,candleAt:candidate.candleAt,
    observedAt,
  };
  if(!validRecord(record))return {events:current,added:false};
  return {
    events:[...current,record].slice(-V4_BACKGROUND_LOG_MAX),
    added:true,
  };
}

export function v4BackgroundLogDocument(events){
  return JSON.stringify({
    schema:V4_BACKGROUND_LOG_SCHEMA,
    strategy:HFM_V4_VERSION,
    note:"PAPER OBSERVATIONS ONLY - NOT BROKER ORDERS OR VERIFIED FILLS",
    events,
  })+"\n";
}
