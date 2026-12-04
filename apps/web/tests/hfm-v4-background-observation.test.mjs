import test from "node:test";
import assert from "node:assert/strict";
import {HFM_V4_VERSION} from "../src/lib/hfm-v4-paper-signal.ts";
import {
  observeV4BackgroundLevels,v4BackgroundObservationStats,
  V4_LEVEL_MAX_MONITOR_MS,
} from "../../../tools/desktop/background-observation-v4.mjs";
import {
  parseV4BackgroundLog,v4BackgroundLogDocument,
} from "../../../tools/desktop/background-journal-v4.mjs";

const BASE=new Date("2026-12-04T13:00:00.000Z");
const tfSeconds={M5:300,M15:900,H1:3600,H4:14400};
const iso=ms=>new Date(ms).toISOString();

function validSnapshot(at,{bid=3775,ask=3775.3}={}){
  const ms=at.valueOf();
  const timeframes=Object.fromEntries(Object.entries(tfSeconds).map(([tf,sec])=>{
    const bars=Array.from({length:220},(_,i)=>({
      time:iso(ms-(220-i)*sec*1000),
      open:3770,high:3780,low:3760,close:3770,tickVolume:100,
    }));
    return [tf,{
      intervalSeconds:sec,volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
      lastCompletedAt:bars.at(-1).time,lastCompletedAgeSeconds:0,bars,
    }];
  }));
  return {
    version:"HFM_MT5_BRIDGE_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",brokerVerified:true,
    status:"LIVE",generatedAt:at.toISOString(),
    quote:{bid,ask,spread:Number((ask-bid).toFixed(5)),
      tickAt:iso(ms-1000),tickAgeSeconds:1},
    specification:{
      digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
      minimumStopDistancePrice:0,contractSizePerLot:1,
      volumeMin:.01,volumeStep:.01,
    },
    timeframes,warnings:[],
  };
}

function paper(side="BUY",at=new Date(BASE.getTime()-10000)){
  const candleAt=iso(at.valueOf()-300000);
  return {
    id:HFM_V4_VERSION+"|"+candleAt+"|"+side,
    version:HFM_V4_VERSION,source:"HFM_LIVE_PAPER_OBSERVATION",
    side,entry:3772,stopLoss:side==="BUY"?3768:3777,
    takeProfit:side==="BUY"?3788:3752,
    observedAt:at.toISOString(),quoteAt:iso(at.valueOf()-1000),
    candleAt,
  };
}

test("BUY TP observes BID, not ASK, using fresh verified HFM snapshot",()=>{
  const event=paper();
  const tooEarly=validSnapshot(BASE,{bid:3787.85,ask:3788.20});
  const first=observeV4BackgroundLevels([event],tooEarly,BASE);
  assert.equal(first.changed,true);
  assert.equal(first.entries[0].levelTouch,undefined,
    "ASK above TP does not mean BUY TP can be closed");
  assert.equal(first.entries[0].monitoringGap,false);
  const later=new Date(BASE.getTime()+5000);
  const touched=observeV4BackgroundLevels(
    first.entries,validSnapshot(later,{bid:3788.10,ask:3788.40}),later);
  assert.equal(touched.entries[0].levelTouch.kind,"TP");
  assert.equal(touched.entries[0].levelTouch.quotePrice,3788.10);
  assert.equal(touched.entries[0].levelTouch.gapDetected,false);
  assert.equal(touched.entries[0].outcome,undefined,
    "no broker outcome may be created");
  assert.equal(v4BackgroundObservationStats(touched.entries).tpObserved,1);
  const saved=v4BackgroundLogDocument(touched.entries);
  assert.deepEqual(parseV4BackgroundLog(saved),touched.entries);
  const same=observeV4BackgroundLevels(
    touched.entries,validSnapshot(later,{bid:3788.10,ask:3788.40}),later);
  assert.equal(same.changed,false);
  assert.strictEqual(same.entries,touched.entries);
});

test("count only newer validated HFM quotes and retain longest sampled interval",()=>{
  const initial=paper();
  const first=observeV4BackgroundLevels([initial],
    validSnapshot(BASE,{bid:3775,ask:3775.3}),BASE);
  assert.equal(first.entries[0].quoteSamples,1);
  assert.equal(first.entries[0].maxSampleGapMs,9000);
  assert.equal(first.entries[0].monitoringGap,false);
  assert.equal(v4BackgroundObservationStats(first.entries).gapAffectedSignals,0);
  const secondAt=new Date(BASE.valueOf()+5000);
  const second=observeV4BackgroundLevels(first.entries,
    validSnapshot(secondAt,{bid:3776,ask:3776.3}),secondAt);
  assert.equal(second.entries[0].quoteSamples,2);
  assert.equal(second.entries[0].maxSampleGapMs,9000,
    "largest interval must survive later shorter intervals");
  const repeat=observeV4BackgroundLevels(second.entries,
    validSnapshot(secondAt,{bid:3776,ask:3776.3}),secondAt);
  assert.equal(repeat.changed,false);
  assert.equal(repeat.entries[0].quoteSamples,2,
    "same quote cannot inflate coverage statistics");
  assert.deepEqual(parseV4BackgroundLog(v4BackgroundLogDocument(second.entries)),
    second.entries);
});

test("legacy log without coverage fields stays readable and gains metrics on new tick",()=>{
  const legacy={...paper(),lastObservedQuoteAt:iso(BASE.valueOf()-1000),
    monitoringGap:true};
  assert.deepEqual(parseV4BackgroundLog(v4BackgroundLogDocument([legacy])),
    [legacy]);
  const later=new Date(BASE.valueOf()+5000);
  const updated=observeV4BackgroundLevels([legacy],
    validSnapshot(later,{bid:3774.8,ask:3775.1}),later);
  assert.equal(updated.entries[0].quoteSamples,1);
  assert.equal(updated.entries[0].maxSampleGapMs,5000);
  assert.equal(updated.entries[0].monitoringGap,true,
    "historic interruption must not be cleared by newer samples");
  assert.deepEqual(parseV4BackgroundLog(v4BackgroundLogDocument(updated.entries)),
    updated.entries);
});

test("invalid sample audit metadata is rejected without replacing the old log",()=>{
  const entry=observeV4BackgroundLevels([paper()],
    validSnapshot(BASE,{bid:3775,ask:3775.3}),BASE).entries[0];
  for(const invalid of [
    {...entry,quoteSamples:0},
    {...entry,quoteSamples:1.5},
    {...entry,quoteSamples:1_000_001},
    {...entry,maxSampleGapMs:-1},
    {...entry,maxSampleGapMs:60000},
    {...entry,quoteSamples:undefined},
    {...entry,maxSampleGapMs:undefined},
    {...entry,maxSampleGapMs:16000,monitoringGap:false},
  ]){
    assert.deepEqual(parseV4BackgroundLog(v4BackgroundLogDocument([invalid])),[]);
  }
});

test("SELL TP observes ASK, not BID, and SELL SL observes ASK",()=>{
  const record=paper("SELL");
  const bidOnly=observeV4BackgroundLevels([record],
    validSnapshot(BASE,{bid:3751.8,ask:3752.2}),BASE);
  assert.equal(bidOnly.entries[0].levelTouch,undefined);
  const later=new Date(BASE.valueOf()+5000);
  const tp=observeV4BackgroundLevels(
    bidOnly.entries,validSnapshot(later,{bid:3751.30,ask:3751.64}),later);
  assert.equal(tp.entries[0].levelTouch.kind,"TP");
  const sl=observeV4BackgroundLevels(
    [record],validSnapshot(BASE,{bid:3776.9,ask:3777.3}),BASE);
  assert.equal(sl.entries[0].levelTouch.kind,"SL");
  assert.equal(sl.entries[0].levelTouch.quotePrice,3777.3);
});

test("BUY SL uses BID and a 15-second missing interval marks ambiguity",()=>{
  const record=paper();
  const at=new Date(BASE.valueOf()+25000);
  const sample=observeV4BackgroundLevels(
    [record],validSnapshot(at,{bid:3767.90,ask:3768.20}),at);
  assert.equal(sample.entries[0].levelTouch.kind,"SL");
  assert.equal(sample.entries[0].levelTouch.gapDetected,true);
  assert.equal(sample.entries[0].monitoringGap,true);
  assert.equal(v4BackgroundObservationStats(sample.entries).gapAffectedTouches,1);
  const restored=parseV4BackgroundLog(v4BackgroundLogDocument(sample.entries));
  assert.deepEqual(restored,sample.entries);
});

test("STALE, clock mismatch, invalid broker and duplicates never update outcomes",()=>{
  const record=paper();
  const base=validSnapshot(BASE,{bid:3788.1,ask:3788.4});
  for(const raw of [
    {...base,status:"STALE"},
    {...base,status:"CLOCK_MISMATCH"},
    {...base,broker:"ANOTHER"},
    {...base,generatedAt:iso(BASE.valueOf()-60000)},
    {...base,quote:{...base.quote,tickAt:iso(BASE.valueOf()+120000)}},
  ]){
    const initial=[record];
    const observed=observeV4BackgroundLevels(initial,raw,BASE);
    assert.equal(observed.changed,false);
    assert.strictEqual(observed.entries,initial);
  }
});

test("monitor expires at 48 hours without converting unknown trajectory to a win",()=>{
  const before=new Date(BASE.valueOf()-V4_LEVEL_MAX_MONITOR_MS-60000);
  const record=paper("BUY",before);
  const reached=observeV4BackgroundLevels(
    [record],validSnapshot(BASE,{bid:3795,ask:3795.3}),BASE);
  assert.equal(reached.entries[0].levelTouch,undefined,
    "level at expiry cannot establish first TP/SL touch");
  assert.equal(reached.entries[0].expiredAt,iso(BASE.valueOf()-1000));
  assert.equal(v4BackgroundObservationStats(reached.entries).expired,1);
  assert.equal(v4BackgroundObservationStats(reached.entries).tpObserved,0);
  const repeat=observeV4BackgroundLevels(reached.entries,
    validSnapshot(new Date(BASE.valueOf()+5000)),new Date(BASE.valueOf()+5000));
  assert.equal(repeat.changed,false);
  assert.deepEqual(parseV4BackgroundLog(
    v4BackgroundLogDocument(reached.entries)),reached.entries);
});

test("missing a price interval stays flagged even if later sampled touch occurs",()=>{
  const record=paper();
  const delayed=new Date(BASE.valueOf()+30000);
  const first=observeV4BackgroundLevels(
    [record],validSnapshot(delayed,{bid:3775,ask:3775.3}),delayed);
  assert.equal(first.entries[0].monitoringGap,true);
  const later=new Date(delayed.valueOf()+5000);
  const tp=observeV4BackgroundLevels(
    first.entries,validSnapshot(later,{bid:3788.1,ask:3788.4}),later);
  assert.equal(tp.entries[0].levelTouch.kind,"TP");
  assert.equal(tp.entries[0].levelTouch.gapDetected,true);
});

test("corrupted persisted sampled touch cannot be accepted as a valid local log",()=>{
  const record=paper();
  const malformed={
    ...record,
    lastObservedQuoteAt:iso(BASE.valueOf()-1000),
    monitoringGap:false,
    levelTouch:{
      kind:"TP",at:iso(BASE.valueOf()-1000),
      quotePrice:3773,gapDetected:false,
    },
  };
  assert.deepEqual(parseV4BackgroundLog(v4BackgroundLogDocument([malformed])),[]);
  const inconsistent={...malformed,levelTouch:{
    ...malformed.levelTouch,quotePrice:3789,gapDetected:true,
  }};
  assert.deepEqual(parseV4BackgroundLog(v4BackgroundLogDocument([inconsistent])),[]);
});
