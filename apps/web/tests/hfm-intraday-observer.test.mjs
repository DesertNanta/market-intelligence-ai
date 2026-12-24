import test from "node:test";
import assert from "node:assert/strict";
import {inspectIntradayBackground, INTRADAY_OBSERVER_URL} from "../src/lib/hfm-intraday-observer.ts";

const NOW=new Date("2026-12-08T05:45:32.000Z");
const observedAt=NOW.toISOString();
const confirmedAt="2026-12-08T05:45:00.000Z";
const candidate={
  id:confirmedAt+":BUY:M5_BREAKOUT",
  side:"BUY",pattern:"M5_BREAKOUT",confirmedM5AtUTC:confirmedAt,
  observedAtUTC:observedAt,expiresAtUTC:"2026-12-08T05:47:00.000Z",
  indicativeEntry:3778.55,stopLoss:3775.20,takeProfit:3783.91,
  riskPrice:3.35,riskRewardGross:1.6,spreadAtObservation:.20,
  atrM5:2.25,rsiM5:59.1,notes:["HFM local observed candidate"],
};
const fixture=()=>({
  version:"HFM_INTRADAY_OBSERVER_V1",
  mode:"LOCAL_READ_ONLY",broker:"HFM",symbol:"XAUUSDc",
  tradeReady:false,strategyStatus:"EXPERIMENTAL_NOT_BACKTESTED",
  checkedAtUTC:observedAt,observerStatus:"SOURCE_VALID",
  sourceReason:"M5_BREAKOUT",dataReady:true,
  timezone:"Asia/Makassar",dayWita:"2026-12-08",
  scannedM5Bars:5,candidatesToday:1,waitsToday:4,
  rejectionReasons:[{reason:"No M5 pattern",count:4}],
  latestDecision:{status:"CANDIDATE",reason:"M5 breakout",
    confirmedM5AtUTC:confirmedAt,observedAtUTC:observedAt},
  activeCandidate:candidate,history:[candidate],
  journalIntegrity:"SHA256_VERIFIED_ON_START_AND_APPEND",
});
test("intraday background target is localhost only, no cloud credentials",()=>{
  assert.equal(INTRADAY_OBSERVER_URL,"http://127.0.0.1:8766/v1/intraday");
});
test("verified observer event has transparent metadata and expires in UI",()=>{
  const r=inspectIntradayBackground(fixture(),NOW);
  assert.equal(r.reason,null);
  assert.equal(r.data?.dataReady,true);
  assert.equal(r.data?.activeCandidate?.side,"BUY");
  assert.equal(r.data?.candidatesToday,1);
  const later=inspectIntradayBackground(fixture(),new Date("2026-12-08T05:48:00Z"));
  assert.equal(later.data?.activeCandidate,null);
  assert.equal(later.data?.dataReady,false);
  assert.match(later.reason,/heartbeat/);
});
test("inconsistent tradeReady, strategy identity and daily counts fail closed",()=>{
  const origin=fixture();
  for(const variant of [
    {tradeReady:true},{broker:"OTHER"},{mode:"LIVE_ORDERS"},
    {strategyStatus:"LIVE_READY"},{scannedM5Bars:1,candidatesToday:4},
    {waitsToday:12},{journalIntegrity:"NOT_VERIFIED"},
    {dayWita:"2026-12-08T00:00:00"},
  ]){
    const r=inspectIntradayBackground({...origin,...variant},NOW);
    assert.equal(r.data,null,JSON.stringify(variant));
  }
});
test("invalid entry/SL/TP and duplicate daily events are rejected",()=>{
  const original=fixture();
  for(const change of [
    {...candidate,stopLoss:3799},
    {...candidate,expiresAtUTC:"2026-12-08T05:50:00Z"},
    {...candidate,riskPrice:0},
    {...candidate,side:"NEITHER"},
    {...candidate,id:"x",observedAtUTC:"2026-12-09T00:00:00Z"},
  ]){
    const r=inspectIntradayBackground({...original,history:[change]},NOW);
    assert.equal(r.data,null,JSON.stringify(change));
  }
  const duplicated=inspectIntradayBackground({
    ...original,history:[candidate,candidate],candidatesToday:2,
    scannedM5Bars:6,waitsToday:4,
  },NOW);
  assert.equal(duplicated.data,null);
});
test("source outage does not show candidate even with fresh observer record",()=>{
  const r=inspectIntradayBackground({
    ...fixture(),dataReady:false,observerStatus:"SOURCE_UNAVAILABLE",
    sourceReason:"Broker is offline",
  },NOW);
  assert.equal(r.data?.activeCandidate,null);
  assert.equal(r.data?.dataReady,false);
});


test("historical candidates honestly show NOT_MONITORED after activating forward audit",()=>{
  const raw=fixture();
  const entry=raw.history[0];
  raw.outcomes={
    version:"HFM_M5_SAMPLED_QUOTE_AUDIT_V1",
    mode:"SAMPLED_QUOTE_RESEARCH_ONLY",
    horizonMinutes:60,maxGapSeconds:45,sampledIntervalSeconds:15,
    realizedPnlAvailable:false,
    counts:{NOT_MONITORED:1,OBSERVING:0,TP_OBSERVED:0,SL_OBSERVED:0,
      TIME_LIMIT:0,DATA_GAP:0},
    results:[{
      id:entry.id,side:entry.side,pattern:entry.pattern,
      observedAtUTC:entry.observedAtUTC,
      status:"NOT_MONITORED",atUTC:null,grossQuoteR:null,
    }],
  };
  const actual=inspectIntradayBackground(raw,NOW);
  assert.equal(actual.data?.outcomes?.counts.NOT_MONITORED,1);
  assert.equal(actual.data?.outcomes?.results[0].grossQuoteR,null);
  assert.equal(actual.data?.outcomes?.realizedPnlAvailable,false);
  const forged={...raw,outcomes:{...raw.outcomes,realizedPnlAvailable:true}};
  assert.equal(inspectIntradayBackground(forged,NOW).data,null);
  const countMismatch={...raw,outcomes:{...raw.outcomes,
    counts:{...raw.outcomes.counts,TP_OBSERVED:1}}};
  assert.equal(inspectIntradayBackground(countMismatch,NOW).data,null);
  const fakeFill={...raw,outcomes:{...raw.outcomes,results:[{
    ...raw.outcomes.results[0],status:"TP_OBSERVED",grossQuoteR:1.6,
  }]}};
  assert.equal(inspectIntradayBackground(fakeFill,NOW).data,null);
});

test("all-time observer evidence is validated and optional for old running worker",()=>{
  const old=inspectIntradayBackground(fixture(),NOW);
  assert.equal(old.data?.evidence,null);
  const totals={
    version:"HFM_M5_CUMULATIVE_EVIDENCE_V1",
    mode:"SAMPLED_QUOTE_RESEARCH_ONLY",
    scope:"LOCAL_APPEND_ONLY_RECORDED_DAYS",
    scannedM5Bars:15,candidates:2,waits:13,
    counts:{NOT_MONITORED:1,OBSERVING:0,TP_OBSERVED:1,SL_OBSERVED:0,
      TIME_LIMIT:0,DATA_GAP:0},
    tradeReady:false,realizedPnlAvailable:false,
  };
  const parsed=inspectIntradayBackground({...fixture(),evidence:totals},NOW);
  assert.equal(parsed.data?.evidence?.counts.TP_OBSERVED,1);
  assert.equal(parsed.data?.evidence?.scannedM5Bars,15);
  assert.equal(parsed.data?.evidence?.tradeReady,false);
  for(const forged of [
    {...totals,realizedPnlAvailable:true},
    {...totals,tradeReady:true},
    {...totals,candidates:1},
    {...totals,counts:{...totals.counts,TP_OBSERVED:2}},
    {...totals,scannedM5Bars:2},
  ]){
    const result=inspectIntradayBackground({...fixture(),evidence:forged},NOW);
    assert.equal(result.data,null,JSON.stringify(forged));
  }
});
