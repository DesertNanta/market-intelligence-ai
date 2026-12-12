import test from "node:test";
import assert from "node:assert/strict";
import {
  DISCOVERY_CACHE_KIND,DISCOVERY_CACHE_TTL_MS,
  signIdxDiscoveryCache,verifyIdxDiscoveryCache,
} from "../src/lib/idx-discovery-cache.ts";

const now=Date.parse("2026-12-08T10:00:00.000Z");
const uidA="user-a-uuid",uidB="user-b-uuid";
const secret="a_server_only_eodhd_api_token_test_value";
const issuer={
  symbol:"BBCA",name:"PT Bank Central Asia",marketCapUsd:1e9,sector:"Banks",
  score:82,eligibleBuy:true,
  fundamentals:{
    source:"EODHD_FUNDAMENTALS",status:"PASS",financialYear:"2025",
    roePercent:18,netMarginPercent:33,peTrailing:16,epsIDR:200,
    annualNetIncomeGrowthPercent:12,reasons:[],
  },
  eligibilityReasons:[],selectionNotes:[],
  estimated20DayTurnoverIdr:5_000_000_000,
  entryDistancePercent:2,stopDistancePercent:4,
  summary:{
    decision:"BUY",close:1000,recentQuality:"NO_FLAGS",staleByCalendarDays:false,
    entry:1020,stopLoss:975,takeProfit1:1080,
  },
};
function report(){
  return {
    version:"IDX_AUTODISCOVERY_V2",
    generatedAt:new Date(now-30_000).toISOString(),
    mode:"EODHD_SCREENER",source:"EODHD_SCREENER",
    coverageNote:"Screened EODHD IDX only",
    providerCreditsPerDiscovery:5,priceHistoryRequests:1,
    fundamentalRequests:1,candidateUniverseCount:1,testedCount:1,
    candidates:[structuredClone(issuer)],
    topBuys:[structuredClone(issuer)],
    funnel:{universeSelected:1,historyAnalyzed:1,technicalEligible:1,
      fundamentalsPassed:1,fundamentalsUnavailable:0,finalEligible:1,
      shortlisted:1},
    errors:[],notes:["research only"],
  };
}
test("signed per-user research cache restores server-generated verified BUY without refresh",()=>{
  const signed=signIdxDiscoveryCache(report(),uidA,secret);
  assert.equal(signed.kind,DISCOVERY_CACHE_KIND);
  assert.ok(!JSON.stringify(signed).includes(secret));
  const read=verifyIdxDiscoveryCache(
    structuredClone(signed),uidA,secret,now,DISCOVERY_CACHE_TTL_MS);
  assert.equal(read?.topBuys[0].symbol,"BBCA");
  assert.equal(read?.funnel.fundamentalsPassed,1);
});
test("another account, rotated API token, edited recommendation, and unsigned legacy caches cannot be reused",()=>{
  const saved=signIdxDiscoveryCache(report(),uidA,secret);
  assert.equal(verifyIdxDiscoveryCache(saved,uidB,secret,now),null);
  assert.equal(verifyIdxDiscoveryCache(saved,uidA,"rotated-server-secret",now),null);
  assert.equal(verifyIdxDiscoveryCache(report(),uidA,secret,now),null);
  const manipulated=structuredClone(saved);
  manipulated.data.topBuys[0].fundamentals.status="PASS";
  manipulated.data.topBuys[0].score=100;
  assert.equal(verifyIdxDiscoveryCache(manipulated,uidA,secret,now),null);
  const fakeNew=structuredClone(saved);
  fakeNew.data.topBuys[0].symbol="BBRI";
  assert.equal(verifyIdxDiscoveryCache(fakeNew,uidA,secret,now),null);
  const tamperedSignature={...saved,signature:"0".repeat(64)};
  assert.equal(verifyIdxDiscoveryCache(tamperedSignature,uidA,secret,now),null);
});
test("cached BUY must remain fundamental-qualified, with matching candidate source row",()=>{
  for(const change of [
    x=>{x.topBuys[0].fundamentals.status="UNAVAILABLE";},
    x=>{x.topBuys[0].summary.close=50;},
    x=>{x.topBuys[0].summary.recentQuality="GAPS";},
    x=>{x.topBuys[0].estimated20DayTurnoverIdr=0;},
    x=>{x.topBuys[0].summary.decision="WAIT";},
    x=>{x.topBuys[0].symbol="BBRI";},
  ]){
    const x=report();change(x);
    // Simulate an accidental server bug: even valid HMAC must not
    // override the required BUY eligibility/row-consistency checks.
    const signed=signIdxDiscoveryCache(x,uidA,secret);
    assert.equal(verifyIdxDiscoveryCache(signed,uidA,secret,now),null);
  }
});
test("calendar age, ahead-of-now timestamps and oversized records invalidate cache",()=>{
  const old=report();old.generatedAt=new Date(now-31*60_000).toISOString();
  assert.equal(verifyIdxDiscoveryCache(signIdxDiscoveryCache(old,uidA,secret),uidA,secret,now),null);
  const future=report();future.generatedAt=new Date(now+1000).toISOString();
  assert.equal(verifyIdxDiscoveryCache(signIdxDiscoveryCache(future,uidA,secret),uidA,secret,now),null);
  const huge=report();huge.coverageNote="X".repeat(350_000);
  assert.throws(()=>signIdxDiscoveryCache(huge,uidA,secret),/bounded/);
  assert.equal(verifyIdxDiscoveryCache(null,uidA,secret,now),null);
});


test("signed cache still rejects impossible funnel totals and malformed entry/stop levels",()=>{
  for(const change of [
    x=>{x.funnel.shortlisted=3;},
    x=>{x.funnel.fundamentalsPassed=3;},
    x=>{x.funnel.historyAnalyzed=0;},
    x=>{x.funnel.finalEligible=0;},
    x=>{x.topBuys[0].summary.entry=1200;x.candidates[0].summary.entry=1200;},
    x=>{x.topBuys[0].summary.stopLoss=1050;x.candidates[0].summary.stopLoss=1050;},
  ]){
    const x=report();change(x);
    const signed=signIdxDiscoveryCache(x,uidA,secret);
    assert.equal(verifyIdxDiscoveryCache(signed,uidA,secret,now),null);
  }
});

test("signed verified BUY cache accepts shares above Rp5,000 when entry, stop, and fundamentals remain valid",()=>{
  const x=report();
  for(const item of [...x.candidates,...x.topBuys]){
    item.summary.close=7500;
    item.summary.entry=7600;
    item.summary.stopLoss=7300;
    item.summary.takeProfit1=8100;
  }
  const signed=signIdxDiscoveryCache(x,uidA,secret);
  assert.equal(verifyIdxDiscoveryCache(signed,uidA,secret,now)?.topBuys[0]?.symbol,"BBCA");
});

test("JSONB key reordering does not invalidate a legitimate per-account signed cache",()=>{
  const snapshot=signIdxDiscoveryCache(report(),uidA,secret);
  const recursivelyReordered=(v)=>{
    if(Array.isArray(v))return v.map(recursivelyReordered);
    if(v&&typeof v==="object")
      return Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,recursivelyReordered(x)]));
    return v;
  };
  const rehydrated=recursivelyReordered(snapshot);
  assert.equal(verifyIdxDiscoveryCache(rehydrated,uidA,secret,now)?.topBuys[0]?.symbol,"BBCA");
  const tampered=recursivelyReordered(snapshot);
  tampered.data.candidates[0].summary.close=9999;
  assert.equal(verifyIdxDiscoveryCache(tampered,uidA,secret,now),null);
});
