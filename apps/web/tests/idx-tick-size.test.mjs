import test from "node:test";
import assert from "node:assert/strict";
import {idxTickPolicy,alignIdxPrice} from "../src/lib/idx-tick-size.ts";
import {generateConditionalEodPlan} from "../src/lib/conditional-trade-plan.ts";
import {inspectCandleQuality} from "../src/lib/eod-chart-quality.ts";

test("IDX 2026 official tick groups use the previous closing price",()=>{
  const cases=[
    [1,1],[199,1],[200,2],[498,2],[500,5],
    [1995,5],[2000,10],[4990,10],[5000,25],[20000,25],
  ];
  for(const [close,tick] of cases){
    const rule=idxTickPolicy(close);
    assert.equal(rule.tickSizeIDR,tick);
    assert.equal(rule.referenceCloseIDR,close);
    assert.equal(rule.basis,"PREVIOUS_CLOSE_NEXT_SESSION_FIXED");
    assert.equal(rule.regime,"IDX_REG_II_A_KEP_00158_2026");
  }
});

test("tick snap conservatively rounds BUY trigger upwards and STOP downwards",()=>{
  assert.equal(alignIdxPrice(201.01,2,"UP"),202);
  assert.equal(alignIdxPrice(201.01,2,"DOWN"),200);
  assert.equal(alignIdxPrice(205,5,"UP"),205);
  assert.equal(alignIdxPrice(2674.12,10,"UP"),2680);
  assert.equal(alignIdxPrice(2674.12,10,"DOWN"),2670);
  assert.equal(alignIdxPrice(5012.23,25,"UP"),5025);
  assert.equal(alignIdxPrice(5012.23,25,"DOWN"),5000);
});

test("invalid closing prices and unsupported fraksi cannot create levels",()=>{
  for(const x of [0,-1,NaN,Infinity,-Infinity]){
    assert.throws(()=>idxTickPolicy(x));
  }
  assert.throws(()=>alignIdxPrice(-1,5,"UP"));
  assert.throws(()=>alignIdxPrice(NaN,5,"DOWN"));
  assert.throws(()=>alignIdxPrice(100,3,"UP"));
});

function candles(origin){
  return Array.from({length:120},(_,i)=>{
    const epoch=Date.UTC(2026,7,5+i);
    const close=origin+1.5*i+10*Math.sin(i*.9);
    return {time:new Date(epoch).toISOString(),epoch,
      open:close-.5,high:close+15,low:close-15,close,volume:100000+i};
  });
}
const now=new Date("2026-12-03T06:00:00.000Z");

test("IDX BUY entry stop and TP are multiples of previous close tick, with recomputed R",()=>{
  const rows=candles(2600);
  const plan=generateConditionalEodPlan("IDX","BBCA",rows,inspectCandleQuality(rows),now);
  assert.equal(plan.decision,"BUY");
  const setup=plan.mainSetup;
  const tick=idxTickPolicy(rows.at(-1).close).tickSizeIDR;
  assert.equal(setup.tickSizeIDR,tick);
  assert.equal(tick,10);
  for(const value of [setup.entry,setup.stopLoss,setup.takeProfit1,setup.takeProfit2])
    assert.equal(value%tick,0);
  assert.ok(setup.stopLoss<setup.entry&&setup.entry<setup.takeProfit1
    &&setup.takeProfit1<setup.takeProfit2);
  assert.ok(Math.abs(setup.rewardRisk1-
    (setup.takeProfit1-setup.entry)/(setup.entry-setup.stopLoss))<1e-5);
  assert.ok(setup.rewardRisk1>=1.5 && setup.rewardRisk2>=2.5);
});

test("XAUUSD retains decimal precision, no BEI tick conversion",()=>{
  const rows=candles(2600);
  const plan=generateConditionalEodPlan("XAUUSD","XAUUSD",rows,inspectCandleQuality(rows),now);
  assert.equal(plan.decision,"BUY");
  assert.equal(plan.mainSetup.tickSizeIDR,null);
  assert.ok(Math.abs(plan.mainSetup.rewardRisk1-1.5)<1e-4);
});

test("BEI exit alert respects fixed previous EOD tick, still never opens short",()=>{
  const rows=candles(3500).map((bar,i)=>({...bar,
    open:bar.open-3*i,high:bar.high-3*i,
    low:bar.low-3*i,close:bar.close-3*i}));
  const plan=generateConditionalEodPlan("IDX","BBRI",rows,inspectCandleQuality(rows),now);
  assert.equal(plan.decision,"SELL");
  const tick=idxTickPolicy(rows.at(-1).close).tickSizeIDR;
  assert.equal(plan.stockExitAlert.belowPrice%tick,0);
  assert.equal(plan.stockExitAlert.takeProfit,null);
  assert.equal(plan.mainSetup,null);
});
