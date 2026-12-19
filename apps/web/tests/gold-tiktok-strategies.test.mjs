import test from "node:test";
import assert from "node:assert/strict";
import {assessGoldTikTokStrategies,sma20_60_m15} from "../src/lib/gold-tiktok-strategies.ts";

const spec={digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
  minimumStopDistancePrice:0,contractSizePerLot:100,volumeMin:.01,volumeStep:.01};
const bar=(t,o,h,l,c)=>({time:new Date(t).toISOString(),
  open:o,high:h,low:l,close:c,tickVolume:100});
function snap(now,m5,h4=[],bid=3760,ask=3760.2){
  return {version:"HFM_MT5_BRIDGE_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",brokerVerified:true,status:"LIVE",
    generatedAt:now.toISOString(),
    quote:{bid,ask,spread:ask-bid,tickAt:new Date(+now-1000).toISOString(),tickAgeSeconds:1},
    specification:spec,timeframes:{
      M5:{intervalSeconds:300,volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
        lastCompletedAt:m5.at(-1)?.time??"",lastCompletedAgeSeconds:0,bars:m5},
      H4:{intervalSeconds:14400,volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
        lastCompletedAt:h4.at(-1)?.time??"",lastCompletedAgeSeconds:0,bars:h4},
    },warnings:[]};
}
test("all four fail closed without source or unverified news",()=>{
  const now=new Date("2026-12-14T15:05:00Z");
  const x=assessGoldTikTokStrategies(null,false,true,now);
  assert.equal(x.length,6);
  assert.ok(x.every(r=>r.status==="WAIT"&&!r.tradeReady&&!r.automaticOrders));
  assert.ok(assessGoldTikTokStrategies(snap(now,[]),true,false,now)
    .every(r=>r.status==="WAIT"));
});
test("NY M30 winter 09:30-10:00 ET is BUY-only watch",()=>{
  const start=Date.parse("2026-12-14T14:30:00Z");
  const m5=Array.from({length:6},(_,i)=>bar(start+i*300000,3760,3762,3759,3760.5));
  const now=new Date("2026-12-14T15:02:00Z");
  const r=assessGoldTikTokStrategies(snap(now,m5),true,true,now)[0];
  assert.equal(r.status,"BUY_WATCH",JSON.stringify(r));
  assert.equal(r.buy,3762.01);
  assert.equal(r.slBuy,3758.99);
  assert.equal(r.sell,null);
});
test("NY M30 summer DST anchors one UTC hour earlier",()=>{
  const start=Date.parse("2026-07-13T13:30:00Z");
  const m5=Array.from({length:6},(_,i)=>bar(start+i*300000,3760,3762,3759,3760.5));
  const now=new Date("2026-07-13T14:02:00Z");
  assert.equal(assessGoldTikTokStrategies(snap(now,m5),true,true,now)[0].status,
    "BUY_WATCH");
});
test("already touched breakout becomes WAIT, not imaginary new position",()=>{
  const start=Date.parse("2026-12-14T14:30:00Z");
  const m5=Array.from({length:7},(_,i)=>bar(start+i*300000,
    3760,i===6?3765:3762,3759,3760.5));
  const now=new Date("2026-12-14T15:07:00Z");
  assert.equal(assessGoldTikTokStrategies(snap(now,m5),true,true,now)[0].status,
    "WAIT");
});
test("M5 New York FVG has stop at breakout low and 2R target",()=>{
  const start=Date.parse("2026-12-14T14:30:00Z");
  const m5=[bar(start,3760,3762,3759,3760),
    bar(start+300000,3760,3761,3759.5,3760),
    bar(start+600000,3761,3765,3760.5,3764),
    bar(start+900000,3765,3767,3762,3766)];
  const now=new Date("2026-12-14T14:51:00Z");
  const r=assessGoldTikTokStrategies(snap(now,m5,[],3766,3766.2),true,true,now)[1];
  assert.equal(r.status,"BUY_WATCH",JSON.stringify(r));
  assert.ok(r.tpBuy>r.buy&&r.buy>r.slBuy);
  assert.ok(Math.abs((r.tpBuy-r.buy)/(r.buy-r.slBuy)-2)<.02);
});
test("London winter 08:00-09:00 local yields research-only two-sided OCO",()=>{
  const start=Date.parse("2026-12-14T08:00:00Z");
  const m5=Array.from({length:12},(_,i)=>bar(start+i*300000,3760,3762,3759,3760.5));
  const now=new Date("2026-12-14T09:05:00Z");
  const r=assessGoldTikTokStrategies(snap(now,m5),true,true,now)[2];
  assert.equal(r.status,"BOTH_WATCH",JSON.stringify(r));
  assert.equal(r.buy,r.slSell);
  assert.equal(r.sell,r.slBuy);
});
test("broker-misaligned H4 closes are refused",()=>{
  const now=new Date("2026-12-14T05:00:00Z");
  const h4=[bar(Date.parse("2026-12-13T22:00:00Z"),3760,3770,3750,3760)];
  const r=assessGoldTikTokStrategies(snap(now,[],h4),true,true,now)[3];
  assert.equal(r.status,"WAIT");
  assert.match(r.reason,/sejajar/);
});

test("NY M15 first 09:30-09:45 ET uses nearer of boundary or 0.3% stop and 1% target",()=>{
  const start=Date.parse("2026-12-14T14:30:00Z");
  const candles=Array.from({length:3},(_,i)=>bar(start+i*300000,
    3760,3770,3750,3760));
  const now=new Date("2026-12-14T14:48:00Z");
  const r=assessGoldTikTokStrategies(snap(now,candles,[],3760,3760.2),
    true,true,now)[4];
  assert.equal(r.id,"NY_M15_ORB");
  assert.equal(r.status,"BOTH_WATCH",JSON.stringify(r));
  assert.equal(r.buy,3770.01);
  assert.equal(r.sell,3749.99);
  assert.ok(r.slBuy<r.buy&&r.slBuy>=r.buy*.997-.02);
  assert.ok(r.slSell>r.sell&&r.slSell<=r.sell*1.003+.02);
  assert.ok(r.tpBuy>=r.buy*1.01);
  assert.ok(r.tpSell<=r.sell*.99);
  assert.equal(r.tradeReady,false);
});
test("NY M15 US summer DST starts 13:30Z not 14:30Z",()=>{
  const start=Date.parse("2026-07-13T13:30:00Z");
  const candles=Array.from({length:3},(_,i)=>bar(start+i*300000,
    3760,3770,3750,3760));
  const now=new Date("2026-07-13T13:48:00Z");
  assert.equal(assessGoldTikTokStrategies(snap(now,candles),true,true,now)[4].status,
    "BOTH_WATCH");
});
test("M15 SMA20/60 needs 61 completed bars, not current unclosed price",()=>{
  const start=Date.parse("2026-12-10T00:00:00Z");
  const bars=Array.from({length:61},(_,i)=>bar(start+i*900000,
    3700+i,3701+i,3699+i,3700+i));
  assert.equal(sma20_60_m15(bars.slice(-60)).trend,"NEUTRAL");
  const r=sma20_60_m15(bars);
  assert.equal(r.trend,"BULLISH");
  assert.ok(r.fast>r.slow);
  const reverse=bars.map(b=>({...b,open:7400-b.open,close:7400-b.close,
    high:7400-b.low,low:7400-b.high}));
  assert.equal(sma20_60_m15(reverse).trend,"BEARISH");
});
test("SMA crossover strategy is WATCH ONLY and NEVER outputs entry/SL/TP",()=>{
  const now=new Date("2026-12-14T15:05:00Z");
  const start=+now-61*900000;
  const m15=Array.from({length:61},(_,i)=>bar(start+i*900000,
    3700+i,3701+i,3699+i,3700+i));
  const s=snap(now,[]);
  s.timeframes.M15={intervalSeconds:900,
    volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",lastCompletedAt:m15.at(-1).time,
    lastCompletedAgeSeconds:0,bars:m15};
  const r=assessGoldTikTokStrategies(s,true,true,now)[5];
  assert.equal(r.status,"BUY_WATCH",JSON.stringify(r));
  assert.equal(r.buy,null);
  assert.equal(r.sell,null);
  assert.equal(r.slBuy,null);
  assert.equal(r.slSell,null);
  assert.match(r.reason,/TIDAK diikuti/);
});
