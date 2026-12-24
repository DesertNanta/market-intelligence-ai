import test from "node:test";
import assert from "node:assert/strict";
import {buildGoldEntryZoneRadar} from "../src/lib/hfm-entry-zone-radar.ts";
const NOW=new Date("2026-12-14T15:12:00Z");
const tf={M5:300,M15:900,H1:3600,H4:14400};
function fixture(dir="UP",spread=.15){
  const now=+NOW;
  const timeframes={};
  for(const [name,sec] of Object.entries(tf)){
    const step=sec*1000,lastStart=now-step-120000;
    const bars=Array.from({length:220},(_,i)=>{
      const base=3760+(dir==="UP"?1:-1)*(i-110)*.12;
      const t=lastStart-(219-i)*step;
      return {time:new Date(t).toISOString(),open:base-.07,
        high:base+.22,low:base-.28,close:base,tickVolume:200};
    });
    const lastClosed=Date.parse(bars.at(-1).time)+step;
    timeframes[name]={intervalSeconds:sec,
      volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
      lastCompletedAt:bars.at(-1).time,
      lastCompletedAgeSeconds:(now-lastClosed)/1000,
      bars};
  }
  const last=timeframes.M5.bars.at(-1).close;
  const bid=last-.15,ask=bid+spread;
  return {version:"HFM_MT5_BRIDGE_V1",
    broker:"HFM",platform:"MT5",symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",
    brokerVerified:true,status:"LIVE",generatedAt:NOW.toISOString(),
    quote:{bid,ask,spread,tickAt:new Date(now-1000).toISOString(),
      tickAgeSeconds:1},specification:{digits:2,point:.01,tickSize:.01,
      stopsLevelPoints:0,minimumStopDistancePrice:0,
      contractSizePerLot:100,volumeMin:.01,volumeStep:.01},
    timeframes,warnings:[]};
}
test("no quote or stale data: never invent entry zone",()=>{
  const missing=buildGoldEntryZoneRadar(null,true,NOW);
  assert.equal(missing.phase,"WAIT_DATA");
  assert.equal(missing.zones.length,0);
  const s=fixture();
  s.generatedAt=new Date(+NOW-40000).toISOString();
  assert.equal(buildGoldEntryZoneRadar(s,true,NOW).zones.length,0);
});
test("official news unknown/blackout: hide all entry levels",()=>{
  const x=buildGoldEntryZoneRadar(fixture(),false,NOW);
  assert.equal(x.phase,"WAIT_NEWS");
  assert.equal(x.zones.length,0);
  assert.equal(x.finalDecision,"WAIT");
});
test("bullish aligned H1/M15: three source-based watch zones, never market entry",()=>{
  const x=buildGoldEntryZoneRadar(fixture(),true,NOW);
  assert.equal(x.phase,"WATCHING",JSON.stringify(x));
  assert.equal(x.bias,"BULLISH");
  assert.deepEqual(x.zones.map(z=>z.id),
    ["M5_EMA20_RETEST","M15_EMA20_RETEST","M5_RANGE_BREAKOUT"]);
  assert.ok(x.zones.every(z=>z.side==="BUY"&&z.stopLoss<z.referenceEntry));
  assert.ok(x.zones.every(z=>z.tp1<z.tp2&&z.tp2<z.tp3));
  assert.ok(x.zones.every(z=>z.tradeReady===false));
  assert.equal(x.probability,null);
  assert.equal(x.profitRateVerified,false);
  assert.equal(x.finalDecision,"WAIT");
  assert.equal(x.automaticOrders,false);
});
test("bearish aligned H1/M15: no false BUY levels",()=>{
  const x=buildGoldEntryZoneRadar(fixture("DOWN"),true,NOW);
  assert.equal(x.phase,"WATCHING",JSON.stringify(x));
  assert.equal(x.bias,"BEARISH");
  assert.ok(x.zones.every(z=>z.side==="SELL"&&z.stopLoss>z.referenceEntry));
  assert.ok(x.zones.every(z=>z.tp1>z.tp2&&z.tp2>z.tp3));
});
test("conflicting H1 vs M15 does not force a trade direction",()=>{
  const s=fixture();
  s.timeframes.M15.bars=s.timeframes.M15.bars.map(x=>{
    const p=7500-x.close;
    return {...x,open:p-.07,high:p+.22,low:p-.28,close:p};
  });
  const x=buildGoldEntryZoneRadar(s,true,NOW);
  assert.equal(x.phase,"WAIT_TREND");
  assert.deepEqual(x.zones,[]);
});
test("wide spread blocks watch, rather than raising alleged confidence",()=>{
  const s=fixture("UP",4);
  const x=buildGoldEntryZoneRadar(s,true,NOW);
  assert.equal(x.finalDecision,"WAIT");
  assert.ok(x.zones.length===3);
  assert.ok(x.zones.every(z=>z.stage==="RISK_BLOCKED"||
    z.stage==="TOO_FAR"||z.stage==="PASSED"));
});
test("strict tick rounding and no stale quote chase",()=>{
  const x=buildGoldEntryZoneRadar(fixture(),true,NOW);
  assert.ok(x.zones.every(z=>{
    return [z.entryLow,z.entryHigh,z.stopLoss,z.tp1,z.tp2,z.tp3]
      .every(v=>Math.abs(v*100-Math.round(v*100))<1e-6);
  }));
  const s=fixture();s.quote.tickAt=new Date(+NOW-60000).toISOString();
  assert.equal(buildGoldEntryZoneRadar(s,true,NOW).phase,"WAIT_DATA");
});
