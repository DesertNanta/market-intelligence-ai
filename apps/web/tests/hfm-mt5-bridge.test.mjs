import test from "node:test";
import assert from "node:assert/strict";
import {
  HFM_MT5_LOCAL_URL,HFM_MT5_TIMEFRAMES,inspectHfmMt5Snapshot,
} from "../src/lib/hfm-mt5-bridge.ts";

const now=new Date("2026-12-03T12:00:00.000Z");
const bars=(intervalSeconds,count=220)=>Array.from({length:count},(_,i)=>{
  const when=now.getTime()-(count-i)*intervalSeconds*1000;
  return {
    time:new Date(when).toISOString(),
    open:3770+i*.01,high:3771+i*.01,low:3769+i*.01,
    close:3770.5+i*.01,tickVolume:100+i,
  };
});
const fixture=()=>({
  version:"HFM_MT5_BRIDGE_V1",
  broker:"HFM",platform:"MT5",symbol:"XAUUSDc",
  mode:"LOCAL_READ_ONLY",brokerVerified:true,status:"LIVE",
  generatedAt:now.toISOString(),
  quote:{bid:3772.1,ask:3772.25,spread:.15,
    tickAt:new Date(now.getTime()-1000).toISOString(),tickAgeSeconds:1},
  specification:{digits:2,point:.01,tickSize:.01,stopsLevelPoints:150,
    minimumStopDistancePrice:1.5,contractSizePerLot:1,
    volumeMin:.01,volumeStep:.01},
  timeframes:Object.fromEntries(Object.entries(HFM_MT5_TIMEFRAMES).map(([tf,secs])=>
    [tf,{intervalSeconds:secs,volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
      lastCompletedAt:bars(secs).at(-1).time,lastCompletedAgeSeconds:0,bars:bars(secs)}])),
  warnings:[],
});

test("local HFM bridge endpoint uses fixed loopback, never cloud broker login",()=>{
  const u=new URL(HFM_MT5_LOCAL_URL);
  assert.equal(u.hostname,"127.0.0.1");
  assert.equal(u.port,"8765");
  assert.equal(u.pathname,"/v1/snapshot");
});

test("trusted, recent, read-only HFM XAUUSDc quote and four closed TFs pass only data-readiness",()=>{
  const raw=fixture();
  const frozen=JSON.stringify(raw);
  const result=inspectHfmMt5Snapshot(raw,now);
  assert.equal(result.dataReady,true,JSON.stringify(result.blockers));
  assert.equal(result.snapshot.symbol,"XAUUSDc");
  assert.equal(result.snapshot.quote.bid,3772.1);
  assert.equal(result.snapshot.specification.minimumStopDistancePrice,1.5);
  assert.deepEqual(Object.keys(result.snapshot.timeframes),["M5","M15","H1","H4"]);
  assert.ok(!("entryReady" in result));
  assert.ok(!("order" in result));
  assert.equal(JSON.stringify(raw),frozen);
});

test("wrong asset, source, broker/platform, API version or trading mode is rejected",()=>{
  for(const patch of [
    {symbol:"XAUUSD"},{symbol:"XAUUSD.FOREX"},{broker:"OtherBroker"},
    {platform:"MT4"},{mode:"AUTO_TRADING"},
    {version:"HFM_MT5_BRIDGE_V2"},
  ]){
    const r=inspectHfmMt5Snapshot({...fixture(),...patch},now);
    assert.equal(r.snapshot,null,JSON.stringify(patch));
    assert.equal(r.dataReady,false);
  }
});

test("broker identity mismatch and incomplete quote/spec data never pass readiness",()=>{
  for(const patch of [
    {brokerVerified:false},{status:"BROKER_MISMATCH"},
    {status:"OFFLINE"},{status:"PARTIAL"},{quote:null},{specification:null},
  ]){
    const r=inspectHfmMt5Snapshot({...fixture(),...patch},now);
    assert.equal(r.dataReady,false,JSON.stringify(patch));
    assert.ok(r.blockers.length>0);
  }
});

test("stale tick or generated snapshot, future time, bad spread and inverted Bid Ask veto readiness",()=>{
  const older=new Date(now.getTime()-20000).toISOString();
  const future=new Date(now.getTime()+180000).toISOString();
  for(const patch of [
    {quote:{...fixture().quote,tickAt:older,tickAgeSeconds:20}},
    {generatedAt:older},
    {generatedAt:future},
    {quote:{...fixture().quote,bid:3773,ask:3772.25,spread:-.75}},
    {quote:{...fixture().quote,spread:9}},
  ]){
    const r=inspectHfmMt5Snapshot({...fixture(),...patch},now);
    assert.equal(r.dataReady,false,JSON.stringify(patch));
    assert.ok(r.blockers.length>0);
  }
});

test("unfinished candle, corrupted OHLC, wrong tick-volume label or missing TF veto",()=>{
  const base=fixture();
  const invalid=[
    {...base,timeframes:{...base.timeframes,M5:{
      ...base.timeframes.M5,bars:[...base.timeframes.M5.bars,
        {...base.timeframes.M5.bars.at(-1),
          time:new Date(now.getTime()-60000).toISOString()}]}}},
    {...base,timeframes:{...base.timeframes,H1:{
      ...base.timeframes.H1,
      bars:base.timeframes.H1.bars.map((b,i)=>i===30?{...b,high:1}:b)}}},
    {...base,timeframes:{...base.timeframes,M15:{
      ...base.timeframes.M15,volumeKind:"REAL_EXCHANGE_VOLUME"}}},
    {...base,timeframes:{...base.timeframes,H4:undefined}},
  ];
  for(const raw of invalid){
    const r=inspectHfmMt5Snapshot(raw,now);
    assert.equal(r.dataReady,false);
  }
});

test("insufficient candle history cannot be misrepresented as EMA200 ready",()=>{
  const base=fixture();
  const short=bars(300,100);
  const x=inspectHfmMt5Snapshot({...base,timeframes:{
    ...base.timeframes,M5:{...base.timeframes.M5,
      lastCompletedAt:short.at(-1).time,bars:short},
  }},now);
  assert.equal(x.dataReady,false);
  assert.ok(x.blockers.some(r=>r.includes("M5")));
});

test("cannot accept user-supplied future timestamps as fresh broker quotes",()=>{
  const base=fixture();
  const r=inspectHfmMt5Snapshot({...base,quote:{...base.quote,
    tickAt:new Date(now.getTime()+120000).toISOString(),
  }},now);
  assert.equal(r.dataReady,false);
});

test("browser rejects impossible age metadata and future quote even if bridge claims LIVE",()=>{
  const base=fixture();
  const mismatch=inspectHfmMt5Snapshot({...base,quote:{
    ...base.quote,tickAgeSeconds:-7199,
  }},now);
  assert.equal(mismatch.dataReady,false);
  assert.ok(mismatch.blockers.some(x=>x.includes("tidak konsisten")));
  const rawMismatch=inspectHfmMt5Snapshot({...base,quote:{
    ...base.quote,rawTickAt:new Date(now.getTime()+7200000).toISOString(),
    rawTickAgeSeconds:0,clockBasis:"EXPLICIT_LOCAL_OFFSET",
    clockOffsetHours:2,
  }},now);
  assert.equal(rawMismatch.dataReady,false);
  assert.ok(rawMismatch.blockers.some(x=>x.includes("mentah")));
  const forwardMs=8000;
  const future=inspectHfmMt5Snapshot({...base,quote:{
    ...base.quote,tickAt:new Date(now.getTime()+forwardMs).toISOString(),
    tickAgeSeconds:-forwardMs/1000,
  }},now);
  assert.equal(future.dataReady,false);
  const futureGenerated=inspectHfmMt5Snapshot({
    ...base,generatedAt:new Date(now.getTime()+forwardMs).toISOString(),
  },now);
  assert.equal(futureGenerated.dataReady,false);
});

test("automatically normalized broker +2h quote passes only with consistent raw timestamps",()=>{
  const base=fixture();
  const quote={...base.quote,
    rawTickAt:new Date(now.getTime()+7199000).toISOString(),
    rawTickAgeSeconds:-7199,
    clockOffsetHours:2,
    clockBasis:"AUTO_TWO_ADVANCING_TICKS",
  };
  const valid=inspectHfmMt5Snapshot({...base,quote},now);
  assert.equal(valid.dataReady,true,JSON.stringify(valid.blockers));
  const falsified=inspectHfmMt5Snapshot({...base,quote:{
    ...quote,clockOffsetHours:3,
  }},now);
  assert.equal(falsified.dataReady,false);
  assert.equal(falsified.snapshot.quote,null);
});

test("bad payload or invalid current clock does not produce a signal",()=>{
  assert.equal(inspectHfmMt5Snapshot(null,now).dataReady,false);
  assert.throws(()=>inspectHfmMt5Snapshot(fixture(),new Date("bad")),/Waktu/);
});

test("user-observed HFM +2h future tick is CLOCK_MISMATCH and never passes data readiness",()=>{
  const base=fixture();
  const bad=inspectHfmMt5Snapshot({...base,status:"CLOCK_MISMATCH",quote:{
    ...base.quote,
    tickAt:new Date(now.getTime()+7199000).toISOString(),
    tickAgeSeconds:-7199,
    rawTickAt:new Date(now.getTime()+7199000).toISOString(),
    rawTickAgeSeconds:-7199,
    clockOffsetHours:null,
    clockBasis:"RAW_MT5_TICK_TIME",
  }},now);
  assert.equal(bad.dataReady,false);
  assert.equal(bad.snapshot?.status,"CLOCK_MISMATCH");
  assert.ok(bad.blockers.length>0);
});

test("explicit local +2 hour broker clock correction preserves raw time but validates normalized UTC",()=>{
  const base=fixture();
  const candidate={...base,quote:{
    ...base.quote,
    rawTickAt:new Date(now.getTime()+7199000).toISOString(),
    rawTickAgeSeconds:-7199,
    clockOffsetHours:2,
    clockBasis:"EXPLICIT_LOCAL_OFFSET",
  }};
  const result=inspectHfmMt5Snapshot(candidate,now);
  assert.equal(result.dataReady,true,JSON.stringify(result.blockers));
  assert.equal(result.snapshot.quote.clockOffsetHours,2);
  assert.equal(result.snapshot.quote.clockBasis,"EXPLICIT_LOCAL_OFFSET");
  assert.equal(result.snapshot.quote.tickAgeSeconds,1);
  const tampered=inspectHfmMt5Snapshot({...candidate,quote:{
    ...candidate.quote,clockOffsetHours:3,
  }},now);
  assert.equal(tampered.dataReady,false);
  assert.equal(tampered.snapshot.quote,null);
});
