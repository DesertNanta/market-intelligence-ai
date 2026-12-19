import test from "node:test";
import assert from "node:assert/strict";
import {assessGoldMultiStrategyDecision} from "../src/lib/gold-multi-strategy-decision.ts";
const now=new Date("2026-12-14T15:15:00Z");
const spec={digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
  minimumStopDistancePrice:0,contractSizePerLot:100,volumeMin:.01,volumeStep:.01};
const quote={bid:3760,ask:3760.2,spread:.2,
  tickAt:new Date(+now-1000).toISOString(),tickAgeSeconds:1};
const snap=()=>({version:"HFM_MT5_BRIDGE_V1",broker:"HFM",
  platform:"MT5",symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",
  brokerVerified:true,status:"LIVE",generatedAt:now.toISOString(),
  quote:{...quote},specification:spec,timeframes:{},warnings:[]});
const setup=(id,status,other={})=>({
  id,title:id,url:"https://www.tiktok.com/@tradebydata.id/video/123",
  status,reason:"fixture",buy:null,sell:null,slBuy:null,slSell:null,
  tpBuy:null,tpSell:null,tradeReady:false,automaticOrders:false,...other,
});
test("data/news gate fail closed and no automated trade decision",()=>{
  let r=assessGoldMultiStrategyDecision([],null,false,true,now);
  assert.equal(r.phase,"WAIT_DATA");
  assert.equal(r.summary,"WAIT");
  r=assessGoldMultiStrategyDecision([],snap(),true,false,now);
  assert.equal(r.phase,"WAIT_NEWS");
  assert.equal(r.finalTradeDecision,"WAIT");
  assert.equal(r.tradeReady,false);
  assert.equal(r.automaticOrders,false);
});
test("confirmed bullish FVG with valid SL/TP becomes research WATCH, not order",()=>{
  const item=setup("NY_M5_FVG","BUY_WATCH",{
    buy:3760.2,slBuy:3758.2,tpBuy:3764.2,
  });
  const r=assessGoldMultiStrategyDecision([item],snap(),true,true,now);
  assert.equal(r.summary,"BUY_WATCH",JSON.stringify(r));
  assert.equal(r.primary?.strategyId,"NY_M5_FVG");
  assert.equal(r.primary?.stage,"CONFIRMED_WATCH");
  assert.equal(r.primary?.rewardRisk,2);
  assert.equal(r.primary?.spreadPctOfRisk,10);
  assert.equal(r.finalTradeDecision,"WAIT");
});
test("confirmed bearish FVG can appear even when no EMA20/50/200 vote supplied",()=>{
  const item=setup("NY_M5_FVG","SELL_WATCH",{
    sell:3760,slSell:3763,tpSell:3754,
  });
  const r=assessGoldMultiStrategyDecision([item],snap(),true,true,now);
  assert.equal(r.summary,"SELL_WATCH");
  assert.equal(r.primary?.side,"SELL");
});
test("high spread, inverted stop or weak reward risk blocks research candidate",()=>{
  const bad=setup("NY_M5_FVG","BUY_WATCH",{
    buy:3760.2,slBuy:3759.7,tpBuy:3760.5,
  });
  let r=assessGoldMultiStrategyDecision([bad],snap(),true,true,now);
  assert.equal(r.phase,"WAIT_RISK");
  assert.equal(r.primary,null);
  assert.ok(r.opportunities[0].blockers.length);
  r=assessGoldMultiStrategyDecision([setup("NY_M5_FVG","BUY_WATCH",{
    buy:3760.2,slBuy:3762,tpBuy:3764,
  })],snap(),true,true,now);
  assert.equal(r.phase,"WAIT_RISK");
});
test("two-sided OCO never becomes a confirmed market entry",()=>{
  const item=setup("NY_M15_ORB","BOTH_WATCH",{
    buy:3770,sell:3750,slBuy:3760,slSell:3760,
    tpBuy:3810,tpSell:3710,
  });
  const r=assessGoldMultiStrategyDecision([item],snap(),true,true,now);
  assert.equal(r.summary,"DUAL_WATCH",JSON.stringify(r));
  assert.equal(r.phase,"WATCH_ONLY");
  assert.equal(r.primary,null);
  assert.equal(r.compatibleCount,2);
  assert.ok(r.opportunities.every(o=>o.stage==="PENDING_BREAKOUT"));
});
test("SMA trend vote cannot create entry without stop/target",()=>{
  const r=assessGoldMultiStrategyDecision([
    setup("SMA20_60_M15","BUY_WATCH"),
  ],snap(),true,true,now);
  assert.equal(r.summary,"WAIT");
  assert.equal(r.primary,null);
  assert.equal(r.opportunities[0].stage,"INFORMATIONAL");
});
test("single-direction pending breakout is WATCH only without fake take profit",()=>{
  const r=assessGoldMultiStrategyDecision([
    setup("NY_M30_BUY","BUY_WATCH",{buy:3770,slBuy:3750}),
  ],snap(),true,true,now);
  assert.equal(r.summary,"BUY_WATCH");
  assert.equal(r.phase,"WATCH_ONLY");
  assert.equal(r.opportunities[0].takeProfit,null);
  assert.equal(r.primary,null);
  assert.equal(r.finalTradeDecision,"WAIT");
});
test("duplicate strategy id does not inflate agreement",()=>{
  const x=setup("NY_M5_FVG","BUY_WATCH",{
    buy:3760.2,slBuy:3758.2,tpBuy:3764.2,
  });
  const r=assessGoldMultiStrategyDecision([x,x],snap(),true,true,now);
  assert.equal(r.observedStrategies,1);
  assert.equal(r.compatibleCount,1);
});
test("stale quote cannot promote a strategy watch",()=>{
  const s=snap();s.quote.tickAt="2026-12-14T14:00:00Z";
  const r=assessGoldMultiStrategyDecision([
    setup("NY_M5_FVG","BUY_WATCH",{buy:3760.2,slBuy:3758,tpBuy:3765}),
  ],s,true,true,now);
  assert.equal(r.summary,"WAIT");
  assert.equal(r.phase,"WAIT_DATA");
});
