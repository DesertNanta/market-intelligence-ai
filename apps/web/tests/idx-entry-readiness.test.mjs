import test from "node:test";
import assert from "node:assert/strict";
import {calculateIdxBuySizing} from "../src/lib/idx-buy-position-sizing.ts";
import {assessIdxManualEntry} from "../src/lib/idx-entry-readiness.ts";

const now=new Date("2026-12-03T08:00:00.000Z");
const setup={
  market:"IDX",symbol:"BBCA",referenceDate:"2026-12-02",
  referenceClose:4990,decision:"BUY",entry:5000,
  stopLoss:4800,takeProfit1:5400,vetoes:[],
};
const good={
  brokerBidIDR:5000,brokerAskIDR:5010,
  brokerQuoteTimeIso:"2026-12-03T07:59:00.000Z",
  maxSpreadPercent:0.4,maxChasePercent:1,
  equityIDR:10_000_000,riskPercent:1,maxAllocationPercent:30,
  buyFeePercent:0.15,sellFeePercent:0.25,slippagePercent:0.1,
  marketSessionReviewed:true,corporateActionReviewed:true,
};
const review=(x=good,p=setup,when=now)=>assessIdxManualEntry(p,x,when);

test("valid manual IDX checks can NEVER issue an automated order",()=>{
  const r=review();
  assert.equal(r.version,"IDX_MANUAL_ENTRY_GATE_V1");
  assert.equal(r.clearance,"MANUAL_REVIEW_REQUIRED");
  assert.equal(r.action,"NO_AUTOMATED_ORDER");
  assert.equal(r.quoteSource,"USER_ENTERED_UNVERIFIED");
  assert.equal(r.quoteRelativeToEntry,"AT_OR_BEYOND");
  assert.equal(r.sizing.status,"VALID");
  assert.ok(r.sizing.lots>0);
  assert.equal(r.sizing.shares,r.sizing.lots*100);
  assert.ok(r.sizing.estimatedCashRequiredIDR<=3_000_000);
  assert.ok(r.sizing.modeledPriceRiskIDR<=100_000);
  assert.ok(!JSON.stringify(r).includes("EXECUTE_NOW"));
});

test("one-lot cash and risk constraints are both enforced including fees and slippage",()=>{
  const s=calculateIdxBuySizing({
    equityIDR:5_000_000,riskPercent:1,maxAllocationPercent:30,
    buyFeePercent:.15,sellFeePercent:.25,slippagePercent:.1,
    entryIDR:5000,stopIDR:4750,takeProfit1IDR:5500,
  });
  assert.equal(s.status,"VALID");
  assert.equal(s.lots,1);
  assert.equal(s.shares,100);
  assert.ok(s.estimatedCashRequiredIDR>500_000);
  assert.ok(s.modeledPriceRiskIDR<=s.riskBudgetIDR);
  assert.ok(s.estimatedCashRequiredIDR<=s.cashAllocationLimitIDR);
  assert.ok(s.theoreticalTarget1NetPerShareIDR>0);
});

test("risk budget too small, high fees or min cash cannot fake an entry lot",()=>{
  const b={
    equityIDR:100_000,riskPercent:1,maxAllocationPercent:100,
    buyFeePercent:.15,sellFeePercent:.25,slippagePercent:.1,
    entryIDR:5000,stopIDR:4800,takeProfit1IDR:5400,
  };
  assert.equal(calculateIdxBuySizing(b).status,"INSUFFICIENT_CAPITAL");
  assert.equal(calculateIdxBuySizing({...b,riskPercent:6}).status,"INVALID");
  assert.equal(calculateIdxBuySizing({...b,stopIDR:5100}).status,"INVALID");
  assert.equal(calculateIdxBuySizing({...b,buyFeePercent:6}).status,"INVALID");
  assert.equal(calculateIdxBuySizing({...b,takeProfit1IDR:5001,
    buyFeePercent:3,sellFeePercent:3,slippagePercent:1}).status,"INVALID");
});

test("an EOD BUY with broker ask below trigger stays BLOCKED",()=>{
  const r=review({...good,brokerBidIDR:4970,brokerAskIDR:4980});
  assert.equal(r.quoteRelativeToEntry,"BELOW_TRIGGER");
  assert.equal(r.clearance,"BLOCKED");
  assert.ok(r.findings.some(x=>x.key==="TRIGGER"&&x.verdict==="BLOCK"));
});

test("chasing a breakout above permitted tolerance is blocked",()=>{
  const r=review({...good,brokerBidIDR:5180,brokerAskIDR:5190});
  assert.equal(r.quoteRelativeToEntry,"TOO_FAR");
  assert.equal(r.clearance,"BLOCKED");
});

test("broker quote stale, inverted, from future or with fake tick must block",()=>{
  for(const changes of [
    {brokerQuoteTimeIso:"2026-12-03T07:50:00.000Z"},
    {brokerQuoteTimeIso:"2026-12-03T08:10:00.000Z"},
    {brokerQuoteTimeIso:null},
    {brokerBidIDR:5100,brokerAskIDR:5090},
    {brokerBidIDR:5001,brokerAskIDR:5010},
    {brokerBidIDR:5000,brokerAskIDR:5050},
  ]){
    const r=review({...good,...changes});
    assert.equal(r.clearance,"BLOCKED",JSON.stringify(changes));
    assert.ok(r.findings.some(x=>x.verdict==="BLOCK"));
  }
});

test("market-session and issuer-news manual checks do not silently self-approve",()=>{
  for(const change of [
    {marketSessionReviewed:false},
    {corporateActionReviewed:false},
    {maxSpreadPercent:null},
    {equityIDR:null},
    {riskPercent:null},
  ]){
    assert.equal(review({...good,...change}).clearance,"BLOCKED");
  }
});

test("old setup, WAIT, future date, invalid EOD ticks or wrong ticker block",()=>{
  for(const p of [
    {...setup,referenceDate:"2026-11-20"},
    {...setup,referenceDate:"2026-12-05"},
    {...setup,decision:"WAIT"},
    {...setup,vetoes:["corporate action"]},
    {...setup,entry:5005},
    {...setup,market:"XAUUSD"},
    {...setup,symbol:"XAU/USD"},
  ]){
    const r=review(good,p);
    assert.equal(r.clearance,"BLOCKED",JSON.stringify(p));
    assert.ok(r.findings.some(x=>x.key==="PLAN"&&x.verdict==="BLOCK"));
  }
});

test("manual check never mutates the EOD reference plan or user inputs",()=>{
  const x=JSON.stringify(good),p=JSON.stringify(setup);
  review();
  assert.equal(JSON.stringify(good),x);
  assert.equal(JSON.stringify(setup),p);
  assert.throws(()=>review(good,setup,new Date("bad")) ,/Waktu pemeriksaan/);
});
