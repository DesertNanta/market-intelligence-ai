import test from "node:test";
import assert from "node:assert/strict";
import {inspectHfmMt5Snapshot} from "../src/lib/hfm-mt5-bridge.ts";
import {
  atr14,emaSeries,rsi14,macdHistogram,evaluateHfmTechnicalSetup,
} from "../src/lib/hfm-mt5-technical.ts";

const now=new Date("2026-12-03T12:00:00.000Z");
const specs={digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
  minimumStopDistancePrice:0,contractSizePerLot:1,volumeMin:.01,volumeStep:.01};
const intervals={M5:300,M15:900,H1:3600,H4:14400};

function bars(interval,settings={}){
  const {slope=.5,amplitude=0,speed=.8,highGap=1.5,lowGap=1.5,
    latestBump=0,phase=0}=settings;
  return Array.from({length:240},(_,i)=>{
    const close=3759+(i-239)*slope+amplitude*Math.sin(i*speed+phase)
      +(i===239?latestBump:0);
    return {
      time:new Date(now.valueOf()-(240-i)*interval*1000).toISOString(),
      open:close-.4,high:close+highGap,low:close-lowGap,
      close,tickVolume:100+i,
    };
  });
}
function snapshot(){
  const candles={
    M5:bars(300,{slope:.15,amplitude:.15,speed:.7,latestBump:.8}),
    M15:bars(900,{slope:.15,amplitude:3,speed:.35,phase:.7,highGap:2.3,lowGap:2.3}),
    H1:bars(3600,{slope:.4,highGap:2,lowGap:2}),
    H4:bars(14400,{slope:.8,highGap:3,lowGap:3}),
  };
  // A completed H1 swing high provides >5R room without inventing resistance.
  candles.H1[220].high=3880;
  // Positive M5 fixture confirms with its candle BODY, not a false bearish
  // liquidity sweep caused by an oversized synthetic final-candle high wick.
  for(let index=233;index<240;index++){
    candles.M5[index].high=candles.M5[index].close+.02;
  }
  const bid=candles.M5.at(-1).close+.15,ask=bid+.34;
  return {
    version:"HFM_MT5_BRIDGE_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",brokerVerified:true,
    status:"LIVE",generatedAt:now.toISOString(),
    quote:{bid,ask,spread:.34,tickAt:new Date(now.valueOf()-1000).toISOString(),
      tickAgeSeconds:1,rawTickAt:new Date(now.valueOf()+7199000).toISOString(),
      rawTickAgeSeconds:-7199,clockOffsetHours:2,
      clockBasis:"EXPLICIT_LOCAL_OFFSET"},
    specification:{...specs},
    timeframes:Object.fromEntries(Object.entries(intervals).map(([name,secs])=>[
      name,{
        intervalSeconds:secs,volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
        lastCompletedAt:candles[name].at(-1).time,
        lastCompletedAgeSeconds:0,bars:candles[name],
      },
    ])),warnings:[],
  };
}

test("indicator math uses closed candles and never returns fake short-series results",()=>{
  assert.deepEqual(emaSeries([1,2,3],20),[]);
  assert.equal(rsi14([1,2,3]),null);
  assert.equal(macdHistogram([1,2,3]),null);
  assert.equal(atr14([{
    time:now.toISOString(),open:1,high:2,low:1,close:2,tickVolume:1,
  }]),null);
  assert.ok(emaSeries(Array.from({length:240},(_,i)=>i+1),20).at(-1)>220);
  assert.equal(rsi14(Array.from({length:240},(_,i)=>i+1)),100);
});

test("owner's bridge LIVE schema can support a close-to-market read-only MTF LIMIT setup",()=>{
  const raw=snapshot();
  assert.equal(inspectHfmMt5Snapshot(raw,now).dataReady,true);
  const result=evaluateHfmTechnicalSetup(raw,now);
  assert.equal(result.status,"TECHNICAL_SETUP",JSON.stringify(result));
  assert.equal(result.side,"BUY");
  assert.equal(result.orderType,"BUY_LIMIT");
  assert.ok(result.entry<raw.quote.ask);
  assert.ok(result.stopLoss<result.entry);
  assert.ok(result.takeProfit>result.entry);
  assert.ok((result.takeProfit-result.entry)/(result.entry-result.stopLoss)>=3);
  assert.ok(raw.quote.ask-result.entry<10);
  assert.equal(result.newsRisk,"UNVERIFIED");
  assert.equal("execution" in result,false);
  assert.equal("orderSend" in result,false);
});

test("research V2 targets may raise win rate but live remains default 3R/5R",()=>{
  const raw=snapshot();
  const live=evaluateHfmTechnicalSetup(raw,now);
  const explicitBaseline=evaluateHfmTechnicalSetup(raw,now,"BASELINE");
  const twoR=evaluateHfmTechnicalSetup(raw,now,"TARGET_2R");
  assert.deepEqual(live,explicitBaseline,
    "No historical research change may silently alter live recommendations");
  assert.equal(live.status,"TECHNICAL_SETUP");
  assert.ok(live.riskReward>=3);
  assert.equal(twoR.status,"TECHNICAL_SETUP");
  assert.equal(twoR.riskReward,2);
  assert.equal(twoR.entry,live.entry);
  assert.equal(twoR.stopLoss,live.stopLoss);
  assert.ok(twoR.takeProfit<live.takeProfit);
  assert.ok(twoR.reasons.some(t=>t.includes("belum terbukti")));
});

test("research candle-body gate can veto a baseline signal without look-ahead",()=>{
  const raw=snapshot();
  const baseline=evaluateHfmTechnicalSetup(raw,now);
  const body=evaluateHfmTechnicalSetup(raw,now,"BODY_CONFIRM_0_3");
  assert.equal(baseline.status,"TECHNICAL_SETUP");
  assert.equal(body.status,"WAIT");
  assert.equal(body.entry,null);
  assert.ok(body.reasons.some(x=>x.includes("body M5")));
});
test("symmetric bearish HFM closed candles create near-bid SELL_LIMIT with structural >=3R",()=>{
  const base=snapshot();
  const center=3759;
  const reflect=v=>2*center-v;
  const flipped=Object.fromEntries(Object.entries(base.timeframes).map(([key,tf])=>[
    key,{...tf,bars:tf.bars.map(b=>({
      ...b,open:reflect(b.open),high:reflect(b.low),
      low:reflect(b.high),close:reflect(b.close),
    }))},
  ]));
  const raw={...base,timeframes:flipped,quote:{
    ...base.quote,bid:reflect(base.quote.ask),ask:reflect(base.quote.bid),
  }};
  assert.equal(inspectHfmMt5Snapshot(raw,now).dataReady,true);
  const result=evaluateHfmTechnicalSetup(raw,now);
  assert.equal(result.status,"TECHNICAL_SETUP",JSON.stringify(result));
  assert.equal(result.side,"SELL");
  assert.equal(result.orderType,"SELL_LIMIT");
  assert.ok(result.entry>raw.quote.bid);
  assert.ok(result.stopLoss>result.entry);
  assert.ok(result.takeProfit<result.entry);
  assert.ok((result.entry-result.takeProfit)/(result.stopLoss-result.entry)>=3);
});

test("missing, stale and +2h unnormalized live data remain WAIT, no entry prices",()=>{
  const base=snapshot();
  for(const raw of [
    null,
    {...base,status:"CLOCK_MISMATCH"},
    {...base,status:"STALE"},
    {...base,quote:{...base.quote,tickAt:
      new Date(now.valueOf()+7199000).toISOString(),tickAgeSeconds:-7199,
      clockOffsetHours:null,clockBasis:"RAW_MT5_TICK_TIME"}},
    {...base,generatedAt:new Date(now.valueOf()-30000).toISOString()},
  ]){
    const r=evaluateHfmTechnicalSetup(raw,now);
    assert.equal(r.status,"WAIT");
    assert.equal(r.entry,null);
    assert.equal(r.stopLoss,null);
    assert.equal(r.takeProfit,null);
  }
});

test("blocked M15 momentum or missing H1 pivot cannot invent a profitable 3R plan",()=>{
  const base=snapshot();
  const m15={
    ...base.timeframes.M15,
    bars:base.timeframes.M15.bars.map((b,i)=>({...b,
      close:3500+i*.4,open:3499+i*.4,high:3503+i*.4,low:3496+i*.4})),
  };
  const noMomentum=evaluateHfmTechnicalSetup({
    ...base,timeframes:{...base.timeframes,M15:m15},
  },now);
  assert.equal(noMomentum.status,"WAIT");
  const h1={
    ...base.timeframes.H1,
    bars:base.timeframes.H1.bars.map((b,i)=>({...b,
      high:i===220?b.close+2:b.high})),
  };
  const noTarget=evaluateHfmTechnicalSetup({
    ...base,timeframes:{...base.timeframes,H1:h1},
  },now);
  assert.equal(noTarget.status,"WAIT");
  assert.equal(noTarget.orderType,null);
});

test("wide broker spread, restrictive stops and expired snapshots veto even trend confirmation",()=>{
  const base=snapshot();
  const spreadBlocked=evaluateHfmTechnicalSetup({
    ...base,quote:{...base.quote,ask:base.quote.bid+2.5,spread:2.5},
  },now);
  assert.equal(spreadBlocked.status,"WAIT");
  const stopBlocked=evaluateHfmTechnicalSetup({
    ...base,specification:{...specs,stopsLevelPoints:7000,
      minimumStopDistancePrice:70},
  },now);
  assert.equal(stopBlocked.status,"WAIT");
  const later=evaluateHfmTechnicalSetup(base,new Date(now.valueOf()+20000));
  assert.equal(later.status,"WAIT");
});

test("no data or insufficient closed-candle history never creates a BUY/SELL recommendation",()=>{
  const raw=snapshot();
  const shortened=raw.timeframes.H4.bars.slice(-150);
  const decision=evaluateHfmTechnicalSetup({
    ...raw,timeframes:{...raw.timeframes,H4:{
      ...raw.timeframes.H4,bars:shortened,
      lastCompletedAt:shortened.at(-1).time,
    }},
  },now);
  assert.equal(decision.status,"WAIT");
  assert.equal(decision.side,null);
});
