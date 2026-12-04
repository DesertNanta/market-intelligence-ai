/**
 * Independent forward-price observations for the Windows background V4 PAPER log.
 *
 * Never claim a trade filled or that TP was reached before SL between samples.
 * A 5-second quote poll can miss entire price moves; gaps are explicit.
 * All price samples must first pass the same strict HFM LIVE/candle validator
 * used by Gold V4. This module never places orders.
 */
import {inspectHfmMt5Snapshot} from "../../apps/web/src/lib/hfm-mt5-bridge.ts";

export const V4_LEVEL_SAMPLE_GAP_MS=15000;
export const V4_MAX_RECORDED_QUOTE_SAMPLES=1_000_000;
export const V4_LEVEL_MAX_MONITOR_MS=48*60*60*1000;

export function observeV4BackgroundLevels(previous,rawSnapshot,now){
  if(!Array.isArray(previous)||previous.length===0)return {
    entries:previous,changed:false,
  };
  const check=inspectHfmMt5Snapshot(rawSnapshot,now);
  const quote=check.snapshot?.quote;
  if(!check.dataReady||!quote)return {
    entries:previous,changed:false,
  };
  const tickMs=Date.parse(quote.tickAt);
  if(!Number.isFinite(tickMs))return {entries:previous,changed:false};
  let changed=false;
  const entries=previous.map(r=>{
    if(r.levelTouch||r.expiredAt)return r;
    const startedAt=Date.parse(r.observedAt);
    const lastAt=Date.parse(r.lastObservedQuoteAt??r.observedAt);
    if(!Number.isFinite(startedAt)||!Number.isFinite(lastAt)||
       tickMs<=startedAt||tickMs<=lastAt)return r;
    const sampleGapMs=tickMs-lastAt;
    const monitoringGap=r.monitoringGap===true||
      sampleGapMs>V4_LEVEL_SAMPLE_GAP_MS;
    // Count only validated, strictly newer broker ticks; never claim
    // complete tick coverage between samples or infer trade outcomes.
    const quoteSamples=Math.min(
      (r.quoteSamples??0)+1,V4_MAX_RECORDED_QUOTE_SAMPLES);
    const maxSampleGapMs=Math.max(r.maxSampleGapMs??0,sampleGapMs);
    const sampled={
      lastObservedQuoteAt:quote.tickAt,monitoringGap,
      quoteSamples,maxSampleGapMs,
    };
    changed=true;
    if(tickMs-startedAt>V4_LEVEL_MAX_MONITOR_MS){
      return {...r,...sampled,expiredAt:quote.tickAt};
    }
    // BUY exits are assessed at Bid; SELL exits at Ask.
    // A sampled touch does NOT establish a broker fill or path ordering.
    const closingPrice=r.side==="BUY"?quote.bid:quote.ask;
    const tp=r.side==="BUY"
      ?closingPrice>=r.takeProfit:closingPrice<=r.takeProfit;
    const sl=r.side==="BUY"
      ?closingPrice<=r.stopLoss:closingPrice>=r.stopLoss;
    if(tp||sl){
      return {...r,...sampled,
        levelTouch:{
          kind:tp?"TP":"SL",
          at:quote.tickAt,quotePrice:closingPrice,
          gapDetected:monitoringGap,
        }};
    }
    return {...r,...sampled};
  });
  return {
    entries:changed?entries:previous,
    changed,
  };
}

export function v4BackgroundObservationStats(entries){
  const stats={
    signals:entries.length,tpObserved:0,slObserved:0,
    gapAffectedTouches:0,gapAffectedSignals:0,
    expired:0,pending:0,
  };
  for(const r of entries){
    if(r.monitoringGap===true)stats.gapAffectedSignals++;
    if(r.levelTouch){
      if(r.levelTouch.kind==="TP")stats.tpObserved++;
      else stats.slObserved++;
      if(r.levelTouch.gapDetected)stats.gapAffectedTouches++;
    }else if(r.expiredAt)stats.expired++;
    else stats.pending++;
  }
  return stats;
}

export function v4BackgroundObservationLabel(record){
  if(record.levelTouch){
    return record.levelTouch.kind==="TP"
      ?"TP tersentuh (harga sampel)":"SL tersentuh (harga sampel)";
  }
  if(record.expiredAt)return "Masa pantau berakhir; hasil tidak diketahui";
  return "Masih dipantau";
}
