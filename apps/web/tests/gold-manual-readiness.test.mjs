import test from "node:test";
import assert from "node:assert/strict";
import { assessManualGoldReadiness } from "../src/lib/gold-manual-readiness.ts";

const now=new Date("2026-12-03T07:00:00.000Z");
const plan={
  market:"XAUUSD",symbol:"XAUUSD",source:"EODHD",isRealtime:false,
  decision:"SELL",referenceDate:"2026-12-02",mainSetup:{
    direction:"SELL",market:"XAUUSD",entry:4000,stopLoss:4020,
    takeProfit1:3970,takeProfit2:3950,riskPerUnit:20,
  },
};
const good={
  brokerBidUsd:4001,brokerAskUsd:4002,
  brokerQuoteTimeIso:"2026-12-03T06:59:00.000Z",
  maxAcceptableSpreadUsd:2,slippageAllowanceUsdPerOz:1,
  equityUsd:10000,maxRiskPercent:1,ouncesPerLot:100,
  minimumLot:.01,lotStep:.01,
  macroReview:"NO_HIGH_IMPACT_REPORTED",
  calendarReviewedAtIso:"2026-12-03T06:58:00.000Z",
  eventTimeIso:null,
};
const review=(input=good,p=plan,when=now)=>assessManualGoldReadiness(p,input,when);

test("all manual fields produce only MANUAL_REVIEW_REQUIRED, never auto order clearance",()=>{
  const r=review();
  assert.equal(r.clearance,"MANUAL_REVIEW_REQUIRED");
  assert.equal(r.action,"NO_AUTOMATED_ORDER");
  assert.equal(r.brokerSource,"USER_ENTERED_UNVERIFIED");
  assert.equal(r.macroSource,"USER_CHECKED_OFFICIAL_CALENDAR_UNVERIFIED");
  assert.equal(r.brokerSpreadUsd,1);
  assert.equal(r.riskBudgetUsd,100);
  assert.equal(r.estimatedLots,.04);
  assert.equal(r.estimatedOunces,4);
  assert.equal(r.modelRiskUsd,88);
  assert.equal(r.priceRelativeToTrigger,"APPROACHING");
  assert.equal(r.direction,"SELL");
  assert.ok(r.findings.some(x=>x.key==="MACRO"&&x.verdict==="WARN"));
  assert.ok(!JSON.stringify(r).includes("GO_TO_TRADE"));
});

test("macro event ±90/30 minute blackout BLOCKS despite otherwise valid quotes",()=>{
  for(const iso of [
    "2026-12-03T08:00:00.000Z", // 60 minutes before
    "2026-12-03T06:40:00.000Z", // 20 minutes after
  ]){
    const r=review({...good,macroReview:"EVENT_TIME_RECORDED",eventTimeIso:iso});
    assert.equal(r.clearance,"BLOCKED");
    assert.ok(r.findings.some(f=>f.key==="EVENT"&&f.verdict==="BLOCK"));
  }
});

test("scheduled event outside blackout is still unverified and needs manual review",()=>{
  const r=review({...good,macroReview:"EVENT_TIME_RECORDED",
    eventTimeIso:"2026-12-03T10:00:00.000Z"});
  assert.equal(r.clearance,"MANUAL_REVIEW_REQUIRED");
  assert.ok(r.findings.some(f=>f.key==="EVENT"&&f.verdict==="WARN"));
});

test("unchecked calendar and stale manual review cannot silently pass",()=>{
  const inputs=[
    {...good,macroReview:"UNCHECKED"},
    {...good,calendarReviewedAtIso:null},
    {...good,calendarReviewedAtIso:"2026-12-03T06:30:00.000Z"},
    {...good,macroReview:"EVENT_TIME_RECORDED",eventTimeIso:null},
  ];
  for(const input of inputs){
    const r=review(input);
    assert.equal(r.clearance,"BLOCKED");
    assert.ok(r.findings.some(f=>["MACRO","EVENT"].includes(f.key)&&f.verdict==="BLOCK"));
  }
});

test("stale, future and malformed broker quote timestamps BLOCK",()=>{
  for(const t of ["2026-12-03T06:55:00.000Z","2026-12-03T07:04:00.000Z",
    "2026-12-03T00:00:00",null]){
    const r=review({...good,brokerQuoteTimeIso:t});
    assert.equal(r.clearance,"BLOCKED");
    assert.ok(r.findings.some(f=>f.key==="QUOTE"&&f.verdict==="BLOCK"));
  }
});

test("quote spreading beyond user max or inverted bid/ask fails closed",()=>{
  for(const input of [
    {...good,brokerAskUsd:4010},
    {...good,brokerBidUsd:4003},
    {...good,maxAcceptableSpreadUsd:0},
    {...good,brokerAskUsd:NaN},
  ]){
    const r=review(input);
    assert.equal(r.clearance,"BLOCKED");
  }
});

test("quote already past SELL trigger never implies fill at EOD trigger",()=>{
  const r=review({...good,brokerBidUsd:3999,brokerAskUsd:4000});
  assert.equal(r.priceRelativeToTrigger,"AT_OR_BEYOND");
  assert.equal(r.clearance,"MANUAL_REVIEW_REQUIRED");
  assert.ok(r.findings.some(f=>f.key==="QUOTE"&&f.verdict==="WARN"));
});

test("position sizing respects broker contract and minimum/step; insufficient risk BLOCKS",()=>{
  const r=review({...good,minimumLot:.1,lotStep:.1});
  assert.equal(r.clearance,"BLOCKED");
  assert.equal(r.estimatedLots,null);
  assert.ok(r.findings.some(f=>f.key==="POSITION"&&f.verdict==="BLOCK"));
  assert.equal(review({...good,equityUsd:0}).clearance,"BLOCKED");
  assert.equal(review({...good,maxRiskPercent:6}).clearance,"BLOCKED");
  assert.equal(review({...good,ouncesPerLot:0}).clearance,"BLOCKED");
  assert.equal(review({...good,slippageAllowanceUsdPerOz:null}).clearance,"BLOCKED");
});

test("WAIT, incorrect market or old EOD plans cannot be unlocked by manual inputs",()=>{
  for(const p of [
    {...plan,decision:"WAIT",mainSetup:null},
    {...plan,market:"IDX"},
    {...plan,referenceDate:"2026-11-01"},
  ]){
    const r=review(good,p);
    assert.equal(r.clearance,"BLOCKED");
    assert.ok(r.findings.some(f=>f.key==="PLAN"&&f.verdict==="BLOCK"));
  }
});

test("invalid now is rejected and input objects are not mutated",()=>{
  assert.throws(()=>review(good,plan,new Date("bad clock")) ,/Waktu pemeriksaan/);
  const before=JSON.stringify(good)+JSON.stringify(plan);
  review();
  assert.equal(JSON.stringify(good)+JSON.stringify(plan),before);
});


test("Gold setup provides hypothetical TP1/TP2 values net of entered spread/slippage, not win probability",()=>{
  const r=review();
  assert.equal(r.estimatedLots,.04);
  assert.equal(r.modelRiskUsd,88);
  assert.equal(r.modelTp1Usd,112); // (30 - 1 spread - 1 slippage) × 4 oz
  assert.equal(r.modelTp2Usd,192); // (50 - 1 spread - 1 slippage) × 4 oz
  assert.ok(Math.abs(r.modeledRewardRisk1-28/22)<1e-10);
  assert.ok(Math.abs(r.modeledRewardRisk2-48/22)<1e-10);
  assert.ok(!("winProbability" in r));
});

test("Gold theoretical TP smaller than modeled broker cost is vetoed despite other inputs",()=>{
  const tpTooClose={...plan,
    mainSetup:{...plan.mainSetup,takeProfit1:3999.9,takeProfit2:3999.8}};
  const r=review(good,tpTooClose);
  assert.equal(r.clearance,"BLOCKED");
  assert.equal(r.modelTp1Usd,null);
  assert.ok(r.findings.some(x=>x.key==="TARGET_AFTER_COST"&&x.verdict==="BLOCK"));
});

test("Gold EOD plan older than four calendar days cannot be manually promoted",()=>{
  const old={...plan,referenceDate:"2026-11-28"};
  const r=review(good,old);
  assert.equal(r.clearance,"BLOCKED");
  assert.ok(r.findings.some(x=>x.key==="PLAN"&&x.verdict==="BLOCK"));
});


test("XAUUSD SELL that chases too far beyond EOD entry is BLOCKED and model risk uses broker bid",()=>{
  const r=review({...good,brokerBidUsd:3990,brokerAskUsd:3991});
  assert.equal(r.priceRelativeToTrigger,"AT_OR_BEYOND");
  assert.equal(r.clearance,"BLOCKED");
  assert.ok(r.findings.some(x=>x.key==="CHASE"&&x.verdict==="BLOCK"));
  assert.ok(r.modelRiskUsd>0);
  assert.ok(r.modelRiskUsd<=r.riskBudgetUsd);
});

test("Gold SELL model at/beyond breakout computes stop and TP payoff from manual bid, not old EOD entry",()=>{
  const baseline=review();
  const triggered=review({...good,brokerBidUsd:3998,brokerAskUsd:3999});
  assert.equal(triggered.clearance,"MANUAL_REVIEW_REQUIRED");
  assert.equal(triggered.priceRelativeToTrigger,"AT_OR_BEYOND");
  assert.ok(triggered.modeledRewardRisk1<baseline.modeledRewardRisk1);
  assert.ok(triggered.modelRiskUsd>=baseline.modelRiskUsd);
  assert.ok(triggered.modelTp1Usd<baseline.modelTp1Usd);
});

test("Gold price past TP1 vetoes entry rather than reusing an already outdated target",()=>{
  const r=review({...good,brokerBidUsd:3969,brokerAskUsd:3970});
  assert.equal(r.clearance,"BLOCKED");
  assert.ok(r.findings.some(x=>x.key==="CHASE"&&x.verdict==="BLOCK"));
});
