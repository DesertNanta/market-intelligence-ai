import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {combineGoldDailyOverview} from "../src/lib/gold-daily-overview.ts";
const radar=(overrides={})=>({
  version:"GOLD_ENTRY_ZONE_RADAR_V1",phase:"WATCHING",
  bias:"BULLISH",bid:3760,ask:3760.2,spread:.2,
  quoteTime:"2026-12-14T15:10:00Z",latestClosedM5:"2026-12-14T15:05:00Z",
  newsClear:true,reason:"test",probability:null,profitRateVerified:false,
  finalDecision:"WAIT",tradeReady:false,automaticOrders:false,
  zones:[{id:"M5_EMA20_RETEST",label:"M5 pullback",side:"BUY",
    entryLow:3758,entryHigh:3760.4,referenceEntry:3760.4,
    stopLoss:3754,tp1:3766,tp2:3769,tp3:3772,invalidation:3754,
    distanceUsd:.2,spreadRiskPct:3.1,stage:"AT_ZONE",reason:"wait confirmation",
    basedOnClosedCandleAt:"2026-12-14T15:10:00Z",
    expiresAt:"2026-12-14T15:20:00Z",tradeReady:false}],
  ...overrides,
});
const decision=(overrides={})=>({
  version:"GOLD_MULTI_STRATEGY_RESEARCH_V1",symbol:"XAUUSDc",
  summary:"BUY_WATCH",phase:"WATCH_ONLY",primary:null,compatibleCount:1,
  buyCount:1,sellCount:0,observedStrategies:1,newsVerified:true,
  reason:"test",confidence:"NOT_ESTIMATED",finalTradeDecision:"WAIT",
  tradeReady:false,automaticOrders:false,opportunities:[{
    strategyId:"NY_M5_FVG",title:"NY FVG M5",side:"BUY",
    stage:"CONFIRMED_WATCH",orderAssumption:"NEXT_BAR_MARKET",
    entry:3760.2,stopLoss:3757.2,takeProfit:3766.2,rewardRisk:2,
    spreadPctOfRisk:6.7,distanceToTrigger:0,blockers:[],reasons:[],
    tradeReady:false,
  }],...overrides,
});
test("merge six strategies with radar levels without trading clearance",()=>{
  const d=combineGoldDailyOverview(radar(),decision());
  assert.equal(d.state,"WATCH_ONLY");
  assert.equal(d.primary?.source,"TIKTOK"); // candle confirmation prioritized
  assert.equal(d.primary?.name,"NY FVG M5");
  assert.equal(d.alternatives[0]?.source,"RADAR");
  assert.equal(d.primary?.supportingIds.length,0); // own strategy not counted
  assert.equal(d.finalEntry,"WAIT");
  assert.equal(d.tradeReady,false);
  assert.equal(d.profitProbability,null);
});
test("news blackout hides all source prices, not just changes status label",()=>{
  const r=combineGoldDailyOverview(radar({newsClear:false,phase:"WAIT_NEWS"}),
    decision());
  assert.equal(r.state,"WAIT_NEWS");
  assert.equal(r.primary,null);
  assert.equal(r.alternatives.length,0);
});
test("stale broker data hides all directional levels",()=>{
  const r=combineGoldDailyOverview(radar({phase:"WAIT_DATA"}),
    decision());
  assert.equal(r.state,"WAIT_DATA");
  assert.equal(r.primary,null);
});
test("EMA trend conflict does not force TikTok direction",()=>{
  const r=combineGoldDailyOverview(radar({phase:"WAIT_TREND",bias:"MIXED"}),
    decision());
  assert.equal(r.state,"WAIT_TREND");
  assert.equal(r.primary,null);
});
test("opposite TikTok directions never become confluence",()=>{
  const opp={...decision().opportunities[0],
    side:"SELL",entry:3759.9,stopLoss:3763.9,takeProfit:3751.9};
  const r=combineGoldDailyOverview(radar(),decision({opportunities:[opp]}));
  assert.equal(r.primary?.source,"RADAR");
  assert.equal(r.conflictingCount,1);
  assert.equal(r.primary?.supportingIds.length,0);
});
test("far entries, passed zones, blocked risks and SMA-only are hidden",()=>{
  const r=combineGoldDailyOverview(radar({
    zones:radar().zones.map(z=>({...z,stage:"PASSED"})),
  }),decision({opportunities:[{...decision().opportunities[0],
    entry:3820,stopLoss:3810,takeProfit:3840}]}));
  assert.equal(r.primary,null);
});
test("no fixed TP for time-exit opening range: do not fabricate TP2/3",()=>{
  const op={...decision().opportunities[0],strategyId:"NY_M30_BUY",
    title:"NY M30",stage:"PENDING_BREAKOUT",orderAssumption:"PENDING_STOP",
    entry:3764,stopLoss:3753,takeProfit:null};
  const r=combineGoldDailyOverview(radar({zones:[]}),
    decision({opportunities:[op]}));
  assert.equal(r.primary?.source,"TIKTOK");
  assert.equal(r.primary?.tp1,null);
  assert.equal(r.primary?.tp2,null);
  assert.equal(r.primary?.tp3,null);
});
test("Gold daily page uses one compact desk, advanced detail and no hard-coded win rate",()=>{
  const s=readFileSync(new URL("../src/components/hfm-mt5-readonly-panel.tsx",import.meta.url),"utf8");
  assert.equal(s.split("<GoldDailyDeskPanel ").length-1,1);
  assert.match(s,/Detail strategi & zona teknikal/);
  assert.match(s,/Backtest strategi & histori HFM/);
  assert.match(s,/Analisis berita lanjutan/);
  assert.doesNotMatch(s,/>80% WIN|confidence:0\.8/);
});
