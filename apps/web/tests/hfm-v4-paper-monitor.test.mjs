import test from "node:test";
import assert from "node:assert/strict";
import {HFM_V4_VERSION} from "../src/lib/hfm-v4-paper-signal.ts";
import {
  readV4ForwardRecords,v4ForwardStats,
} from "../src/lib/hfm-v4-forward-journal.ts";
import {
  observeV4PaperLevels,v4ObservedLevelStats,
} from "../src/lib/hfm-v4-paper-monitor.ts";

const NOW=new Date("2026-12-04T13:00:15.000Z");
const intervals={M5:300,M15:900,H1:3600,H4:14400};
function snapshot(quote={bid:3788.1,ask:3788.44},at=NOW){
  const t=at.valueOf(),tick=new Date(t-1000).toISOString();
  return {
    version:"HFM_MT5_BRIDGE_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",brokerVerified:true,
    status:"LIVE",generatedAt:at.toISOString(),
    quote:{...quote,spread:quote.ask-quote.bid,tickAt:tick,tickAgeSeconds:1},
    specification:{digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
      minimumStopDistancePrice:0,contractSizePerLot:1,volumeMin:.01,volumeStep:.01},
    timeframes:Object.fromEntries(Object.entries(intervals).map(([name,sec])=>{
      const lastEnd=t-5000,base=lastEnd-sec*1000;
      const bars=Array.from({length:220},(_,i)=>({
        time:new Date(base-(219-i)*sec*1000).toISOString(),
        open:3770,high:3780,low:3760,close:3770,tickVolume:100,
      }));
      return [name,{intervalSeconds:sec,
        volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
        lastCompletedAt:bars.at(-1).time,lastCompletedAgeSeconds:5,bars}];
    })),warnings:[],
  };
}
function entry(side="BUY",agoSeconds=10){
  const captured=new Date(NOW.valueOf()-agoSeconds*1000);
  const initialTick=new Date(captured.valueOf()-1000).toISOString();
  return {
    id:HFM_V4_VERSION+"|2026-12-04T12:55:00.000Z|"+side,
    strategy:HFM_V4_VERSION,symbol:"XAUUSDc",
    capturedAt:captured.toISOString(),quoteAt:initialTick,
    candleAt:"2026-12-04T12:55:00.000Z",
    side,entry:3772,stopLoss:side==="BUY"?3768:3777,
    takeProfit:side==="BUY"?3788:3752,
    spread:.34,plannedRr:4,
    outcome:"PENDING",
  };
}

test("sampled BUY TP is an observation but does not count as a filled trade",()=>{
  const x=entry();
  const output=observeV4PaperLevels([x],snapshot(),NOW);
  assert.equal(output[0].levelTouch.kind,"TP");
  assert.equal(output[0].levelTouch.quotePrice,3788.1);
  assert.equal(output[0].levelTouch.gapDetected,false);
  assert.equal(output[0].outcome,"PENDING");
  assert.equal(v4ForwardStats(output).winRate,null);
  assert.deepEqual(v4ObservedLevelStats(output),{
    tpObserved:1,slObserved:0,withDataGap:0,withoutDataGap:1,stillPending:0,
  });
  assert.strictEqual(observeV4PaperLevels(output,snapshot(),NOW),output,
    "same sampled quote cannot change observations");
  const loaded=readV4ForwardRecords(JSON.stringify(output));
  assert.equal(loaded[0].levelTouch.kind,"TP");
  assert.equal(loaded[0].outcome,"PENDING");
});

test("SELL touches are evaluated with ASK, never BID",()=>{
  const x=entry("SELL");
  const falseHit=snapshot({bid:3751.80,ask:3752.20});
  const first=observeV4PaperLevels([x],falseHit,NOW);
  assert.equal(first[0].levelTouch,undefined,
    "bid crossed SELL TP but ASK did not");
  assert.equal(first[0].lastObservedQuoteAt,falseHit.quote.tickAt);
  const at=new Date(NOW.valueOf()+5000);
  const trueHit=snapshot({bid:3751.30,ask:3751.64},at);
  const second=observeV4PaperLevels(first,trueHit,at);
  assert.equal(second[0].levelTouch.kind,"TP");
  assert.equal(second[0].levelTouch.quotePrice,3751.64);
});

test("BUY SL touch is detected from BID; BUY ASK cannot falsely protect SL",()=>{
  const at=NOW;
  const x=entry("BUY");
  const quote=snapshot({bid:3767.90,ask:3768.24},at);
  const [observed]=observeV4PaperLevels([x],quote,at);
  assert.equal(observed.levelTouch.kind,"SL");
  assert.equal(v4ObservedLevelStats([observed]).slObserved,1);
});

test("STALE, mismatched, wrong-source or future quotes never update the journal",()=>{
  const x=entry();
  for(const raw of [
    {...snapshot(),status:"STALE"},
    {...snapshot(),brokerVerified:false},
    {...snapshot(),symbol:"XAUUSD"},
    {...snapshot(),quote:{...snapshot().quote,
      tickAt:new Date(NOW.valueOf()+120000).toISOString()}},
  ]){
    const original=[x];
    assert.strictEqual(observeV4PaperLevels(original,raw,NOW),original);
  }
});

test("a missed polling interval is flagged and never presented as broker fill",()=>{
  const x=entry("BUY",60);
  const first=observeV4PaperLevels([x],snapshot(),NOW);
  assert.equal(first[0].levelTouch.kind,"TP");
  assert.equal(first[0].levelTouch.gapDetected,true);
  assert.equal(v4ObservedLevelStats(first).withDataGap,1);
  const loaded=readV4ForwardRecords(JSON.stringify(first));
  assert.equal(loaded[0].levelTouch.gapDetected,true);
});

test("manual review and skipped records are never rewritten by an observer",()=>{
  for(const outcome of ["REVIEWED","SKIPPED"]){
    const x={...entry(),outcome};
    const original=[x];
    assert.strictEqual(observeV4PaperLevels(original,snapshot(),NOW),original);
  }
});

test("a tampered level touch that never reached TP is discarded on loading",()=>{
  const record={...entry(),levelTouch:{
    kind:"TP",at:new Date(NOW.valueOf()-1000).toISOString(),
    quotePrice:3773,gapDetected:false,
  }};
  const read=readV4ForwardRecords(JSON.stringify([record]));
  assert.equal(read.length,1);
  assert.equal(read[0].levelTouch,undefined);
});
