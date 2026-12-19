import test from "node:test";
import assert from "node:assert/strict";
import {buildIdxDecisionBrief} from "../src/lib/idx-decision-brief.ts";

const report={
  symbol:"BBCA",displayName:"Bank Central Asia",source:"EODHD",
  exchange:"IDX",currency:"IDR",isRealtime:false,pricing:"UNADJUSTED_OHLC",
  lastTradingDate:"2026-12-18",lastTradeDateAgeDays:1,
  candlesUsed:220,close:1000,trend:"UP",rsi14:61,relativeVolume20:1.22,
  support20:945,resistance20:1070,staleByCalendarDays:false,
  summary:["Struktur menguat."],
};
const breakout={market:"IDX",direction:"BUY",
  type:"CONDITIONAL_STOP_ENTRY_NEXT_SESSION",
  expiresOn:"NEXT_NEW_EOD_CANDLE",
  entry:1080,stopLoss:1030,takeProfit1:1155,takeProfit2:1205,
  riskPerUnit:50,rewardRisk1:1.5,rewardRisk2:2.5,tickSizeIDR:5,
  activation:"Breakout"};
const plan={
  version:"CONDITIONAL_EOD_SETUP_V1",market:"IDX",symbol:"BBCA",
  source:"EODHD",isRealtime:false,referenceDate:"2026-12-18",
  referenceClose:1000,decision:"BUY",mainSetup:breakout,buyWatch:breakout,
  stockExitAlert:null,vetoes:[],nextAction:"BUY hanya jika breakout.",
};
const pullback={
  version:"IDX_CONFIRMED_SUPPORT_PULLBACK_V1",
  status:"WATCH_PULLBACK",symbol:"BBCA",asOf:"2026-12-18",
  referenceClose:1000,zoneLow:950,zoneHigh:975,support:955,
  touches:3,touchDates:["2026-10-12","2026-11-10","2026-12-01"],
  entry:960,stopLoss:925,takeProfit1:1040,takeProfit2:1080,
  rewardRisk1:2.28,rewardRisk2:3.42,riskPerShare:35,
  distanceFromClosePct:4,tickSizeIDR:5,
  tp1Source:"CONFIRMED_SWING_RESISTANCE",
  tp2Source:"RISK_MULTIPLE_PROJECTION",
  isRealtime:false,orderReady:false,
  reasons:[],vetoes:[],confirmation:"Tunggu reaksi harga",expiresOn:"NEXT_NEW_EOD_CANDLE",
};
const quality={recent:{status:"NO_FLAGS"}};
const call=(r={},p={},q=quality,s=null)=>
  buildIdxDecisionBrief({...report,...r},{...plan,...p},q,s);

test("above-close breakout never appears in stock main decision when support is absent",()=>{
  const result=call();
  assert.equal(result.condition,"BAGUS_TEKNIKAL");
  assert.equal(result.action,"WAIT");
  assert.equal(result.waitAt,null);
  assert.equal(result.mainLevels,null);
  assert.equal(result.watchOnlyLevels,null);
  assert.equal(result.breakoutAlternative,null);
  assert.equal(result.fundamentalsVerified,false);
  assert.equal(result.orderReady,false);
  assert.match(result.actionReason,/breakout/i);
});
test("confirmed below-close support takes priority and retains genuine stop/target",()=>{
  const result=call({}, {},quality,pullback);
  assert.equal(result.action,"WATCH_PULLBACK");
  assert.equal(result.waitAt,960);
  assert.equal(result.pullbackPlan.entry,960);
  assert.ok(result.pullbackPlan.entry<result.referenceClose);
  assert.equal(result.pullbackPlan.stopLoss,925);
  assert.equal(result.pullbackPlan.takeProfit1,1040);
  assert.equal(result.breakoutAlternative,null);
  assert.equal(result.mainLevels,null);
  assert.equal(result.orderReady,false);
});
test("valid support does not need a breakout decision, but must retain zero plan veto",()=>{
  const result=call({}, {decision:"WAIT",mainSetup:null},quality,pullback);
  assert.equal(result.action,"WATCH_PULLBACK");
  const blocked=call({}, {vetoes:["QC gagal"]},quality,pullback);
  assert.equal(blocked.action,"WAIT");
  assert.equal(blocked.waitAt,null);
});
test("bearish stock reports exit only for existing holdings, no BUY trigger above close",()=>{
  const result=call({trend:"DOWN",rsi14:38},{
    decision:"SELL",mainSetup:null,
    stockExitAlert:{direction:"SELL_TO_EXIT_ONLY",belowPrice:910,
      takeProfit:null,explanation:"Turun."},
  });
  assert.equal(result.condition,"BURUK_TEKNIKAL");
  assert.equal(result.action,"REVIEW_EXIT");
  assert.equal(result.exitBelow,910);
  assert.equal(result.waitAt,null);
  assert.equal(result.mainLevels,null);
  assert.equal(result.watchOnlyLevels,null);
});
test("mixed trend remains WAIT and no legacy breakout price is exposed",()=>{
  const result=call({trend:"MIXED",rsi14:53},
    {decision:"WAIT",mainSetup:null});
  assert.equal(result.condition,"NETRAL");
  assert.equal(result.action,"WAIT");
  assert.equal(result.waitAt,null);
  assert.equal(result.breakoutAlternative,null);
});
test("stale data, mismatched symbol, bad data quality force no levels",()=>{
  const results=[
    call({}, {vetoes:["Kualitas OHLC belum aman."]},quality,pullback),
    call({}, {},{recent:{status:"REVIEW"}},pullback),
    call({staleByCalendarDays:true,lastTradeDateAgeDays:9},{},quality,pullback),
    call({}, {symbol:"TLKM"},quality,pullback),
  ];
  for(const item of results){
    assert.equal(item.condition,"DATA_PERLU_CEK");
    assert.equal(item.action,"WAIT");
    assert.equal(item.waitAt,null);
    assert.equal(item.pullbackPlan,null);
    assert.equal(item.support,null);
  }
});
test("forged support entry above close or bad risk ladder never becomes BUY",()=>{
  for(const bad of [
    {...pullback,entry:1020},
    {...pullback,stopLoss:970},
    {...pullback,touches:1},
    {...pullback,takeProfit1:950},
    {...pullback,symbol:"BMRI"},
  ]){
    const item=call({}, {},quality,bad);
    assert.notEqual(item.action,"WATCH_PULLBACK");
    assert.equal(item.waitAt,null);
  }
});


test("valid single swing with EMA20 confluence can be watched, but a forged single pivot cannot",()=>{
  const sample={
    version:"IDX_CONFIRMED_SUPPORT_PULLBACK_V1",status:"WATCH_PULLBACK",
    symbol:"BBCA",asOf:"2026-12-18",referenceClose:1000,
    method:"SWING_EMA20_CONFLUENCE",rejectionStage:"NONE",
    observedSupport:null,zoneLow:950,zoneHigh:975,support:955,
    touches:1,touchDates:["2026-12-15"],entry:960,stopLoss:925,
    takeProfit1:1015,takeProfit2:1050,
    rewardRisk1:1.57,rewardRisk2:2.57,
    tp1Source:"RISK_MULTIPLE_PROJECTION",tp2Source:"RISK_MULTIPLE_PROJECTION",
    distanceFromClosePct:4,isRealtime:false,orderReady:false,
    reasons:[],vetoes:[],
  };
  const result=call({}, {},quality,sample);
  assert.equal(result.action,"WATCH_PULLBACK");
  assert.equal(result.waitAt,960);
  assert.equal(result.pullbackPlan.tp1Source,"RISK_MULTIPLE_PROJECTION");
  const invalid=call({}, {},quality,{...sample,method:"RETEST_CLUSTER"});
  assert.equal(invalid.action,"WAIT");
  assert.equal(invalid.waitAt,null);
});
