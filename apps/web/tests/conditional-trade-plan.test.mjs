import test from "node:test";
import assert from "node:assert/strict";
import { generateConditionalEodPlan } from "../src/lib/conditional-trade-plan.ts";
import { inspectCandleQuality } from "../src/lib/eod-chart-quality.ts";

const now = new Date("2026-12-03T06:00:00.000Z");
function fixture(drift, length = 120, origin=2600) {
  return Array.from({length},(_,i)=>{
    const epoch=Date.UTC(2026,7,5+i);
    const close=origin + drift*i + 10*Math.sin(i*.9);
    return {time:new Date(epoch).toISOString(),epoch,
      open:close-.5,high:close+15,low:close-15,close,volume:100000+i};
  });
}
function calc(market, candles, clock=now, q=inspectCandleQuality(candles)) {
  return generateConditionalEodPlan(market,market==="IDX"?"BBCA":"XAUUSD",candles,q,clock);
}
function safeChronology(plan) {
  const side=plan.mainSetup;
  assert.ok(side);
  if(side.direction==="SELL") {
    assert.ok(side.takeProfit2<side.takeProfit1);
    assert.ok(side.takeProfit1<side.entry);
    assert.ok(side.entry<side.stopLoss);
    assert.ok(side.entry<plan.referenceClose);
  } else {
    assert.ok(side.stopLoss<side.entry);
    assert.ok(side.entry<side.takeProfit1);
    assert.ok(side.takeProfit1<side.takeProfit2);
    assert.ok(side.entry>plan.referenceClose);
  }
  const actualR1=Math.abs(side.takeProfit1-side.entry)/side.riskPerUnit;
  const actualR2=Math.abs(side.takeProfit2-side.entry)/side.riskPerUnit;
  assert.ok(Math.abs(actualR1-side.rewardRisk1)<.0001);
  assert.ok(Math.abs(actualR2-side.rewardRisk2)<.0001);
  if(plan.market==="IDX") {
    const tick=side.tickSizeIDR;
    assert.ok([1,2,5,10,25].includes(tick));
    for(const price of [side.entry,side.stopLoss,side.takeProfit1,side.takeProfit2]){
      assert.equal(price % tick,0);
    }
    assert.ok(actualR1>=1.5-.0001 && actualR2>=2.5-.0001);
  } else {
    assert.equal(side.tickSizeIDR,null);
    assert.ok(Math.abs(actualR1-1.5)<.0001);
    assert.ok(Math.abs(actualR2-2.5)<.0001);
  }
  assert.equal(side.expiresOn,"NEXT_NEW_EOD_CANDLE");
}

test("XAUUSD descending EOD trend produces conditional SELL with entry stop TP1 TP2 below reference price",()=>{
  const plan=calc("XAUUSD",fixture(-1.5));
  assert.equal(plan.decision,"SELL");
  assert.equal(plan.currency,"USD_PER_TROY_OUNCE");
  assert.equal(plan.isRealtime,false);
  assert.equal(plan.mainSetup.direction,"SELL");
  assert.equal(plan.mainSetup.market,"XAUUSD");
  safeChronology(plan);
  assert.equal(plan.requiresManualConfirmation,true);
  assert.ok(plan.cautions.some(item=>item.includes("CPI/NFP/FOMC")));
});

test("XAUUSD rising trend produces conditional BUY and separate watch-only SELL levels",()=>{
  const plan=calc("XAUUSD",fixture(1.5));
  assert.equal(plan.decision,"BUY");
  assert.equal(plan.mainSetup.direction,"BUY");
  safeChronology(plan);
  assert.equal(plan.sellWatch.direction,"SELL");
  assert.ok(plan.sellWatch.entry < plan.referenceClose);
  assert.equal(plan.sellWatch.market,"XAUUSD");
});

test("IDX bearish decision is SELL_TO_EXIT_ONLY and never opens short or invents TP",()=>{
  const plan=calc("IDX",fixture(-1.5));
  assert.equal(plan.decision,"SELL");
  assert.equal(plan.mainSetup,null);
  assert.equal(plan.stockExitAlert.direction,"SELL_TO_EXIT_ONLY");
  assert.equal(plan.stockExitAlert.takeProfit,null);
  assert.equal(plan.sellWatch,null);
  assert.ok(plan.cautions.some(item=>item.includes("SELL")));
});

test("IDX bullish decision is long BUY with ATR-based TP, IDR and confirmed next-session trigger",()=>{
  const plan=calc("IDX",fixture(1.5));
  assert.equal(plan.decision,"BUY");
  assert.equal(plan.mainSetup.direction,"BUY");
  assert.equal(plan.currency,"IDR");
  safeChronology(plan);
  assert.ok(plan.nextAction.includes("bersyarat"));
});

test("mixed trend does not fabricate BUY or SELL; only candidate conditional watch levels",()=>{
  const plan=calc("XAUUSD",fixture(0));
  assert.equal(plan.decision,"WAIT");
  assert.equal(plan.mainSetup,null);
  assert.ok(plan.buyWatch !== null && plan.sellWatch !== null);
  assert.equal(plan.vetoes.length,0);
});

test("stale data, insufficient EMA history and provider-review flags each force WAIT without levels",()=>{
  const good=fixture(-1.5);
  const cases=[
    calc("XAUUSD",good,new Date("2027-01-15T00:00:00Z")),
    calc("XAUUSD",good.slice(-30)),
    calc("XAUUSD",good,now,{...inspectCandleQuality(good),status:"REVIEW"}),
  ];
  for(const result of cases){
    assert.equal(result.decision,"WAIT");
    assert.equal(result.mainSetup,null);
    assert.equal(result.buyWatch,null);
    assert.equal(result.sellWatch,null);
    assert.ok(result.vetoes.length>0);
  }
});

test("invalid timestamps, future dates and OHLC do not produce recommendations",()=>{
  const good=fixture(1.5);
  const dup=[...good.slice(0,45),{...good[45],epoch:good[44].epoch},...good.slice(46)];
  const bad=[...good.slice(0,99),{...good[99],high:0},...good.slice(100)];
  const future=fixture(1.5).map(row=>({...row,
    epoch:row.epoch+365*86400000,
    time:new Date(row.epoch+365*86400000).toISOString()}));
  for(const data of [dup,bad,future]){
    // Supply a neutral quality facade because invalid data may be rejected upstream by the provider.
    const quality={status:"NO_FLAGS",totalFlags:0,flags:[],truncated:false,basis:"UNADJUSTED_PROVIDER_EOD"};
    const result=calc("XAUUSD",data,now,quality);
    assert.equal(result.decision,"WAIT");
    assert.equal(result.mainSetup,null);
    assert.ok(result.vetoes.length>0);
  }
});

test("EOD plan never mutates downloaded provider data or fabricate a live broker quote",()=>{
  const rows=fixture(-1.5);
  const snapshot=JSON.stringify(rows);
  const plan=calc("XAUUSD",rows);
  assert.equal(JSON.stringify(rows),snapshot);
  assert.equal(plan.source,"EODHD");
  assert.equal(plan.timeframe,"1day");
  assert.equal(plan.isRealtime,false);
  assert.equal(plan.decisionBasis,"TECHNICAL_EOD_CONDITIONAL_NOT_EXECUTION_INSTRUCTION");
});
