import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {
  OUTCOME_VERSION,verifiedOutcomeJournal,startOutcome,observeOutcomes,
  outcomeSummary,quoteMarkR,
} from "../scripts/hfm-intraday-quote-outcomes.mjs";

const epoch=new Date("2026-12-08T08:10:13.637Z");
function fixture() {
  const dir=mkdtempSync(join(tmpdir(),"hfm-outcome-"));
  return {file:join(dir,"outcomes.jsonl"),
    cleanup:()=>rmSync(dir,{recursive:true,force:true})};
}
const buy={
  id:"2026-12-08T08:10:00.000Z:BUY:M5_PULLBACK",
  side:"BUY",pattern:"M5_PULLBACK",
  observedAtUTC:epoch.toISOString(),
  expiresAtUTC:"2026-12-08T08:12:00.000Z",
  indicativeEntry:3779.35,stopLoss:3772.86,takeProfit:3789.74,riskPrice:6.49,
};
const sell={
  id:"2026-12-08T08:10:00.000Z:SELL:M5_PULLBACK",
  side:"SELL",pattern:"M5_PULLBACK",
  observedAtUTC:epoch.toISOString(),
  expiresAtUTC:"2026-12-08T08:12:00.000Z",
  indicativeEntry:3779.35,stopLoss:3785.84,takeProfit:3768.96,riskPrice:6.49,
};
const later=(seconds)=>new Date(epoch.valueOf()+seconds*1000);
const snapshot=(at,bid,ask)=>({
  version:"HFM_MT5_BRIDGE_V1",broker:"HFM",symbol:"XAUUSDc",
  mode:"LOCAL_READ_ONLY",status:"LIVE",brokerVerified:true,
  quote:{bid,ask,tickAt:new Date(at.valueOf()-900).toISOString()},
});

test("older 8 December candidates are NOT_MONITORED, never backfilled after new deployment",()=>{
  const t=fixture();try{
    const state=verifiedOutcomeJournal(t.file);
    assert.equal(startOutcome(t.file,state,buy,later(500)),false);
    assert.equal(state.rows.length,0);
    const report=outcomeSummary(state,[buy],later(500));
    assert.equal(report.counts.NOT_MONITORED,1);
    assert.equal(report.results[0].status,"NOT_MONITORED");
    assert.equal(report.realizedPnlAvailable,false);
  }finally{t.cleanup();}
});
test("an expired signal is never newly enrolled even within 120s after its observation",()=>{
  const t=fixture();try{
    const state=verifiedOutcomeJournal(t.file);
    assert.equal(startOutcome(t.file,state,buy,later(108)),false);
    assert.equal(state.rows.length,0);
    assert.equal(outcomeSummary(state,[buy]).counts.NOT_MONITORED,1);
  }finally{t.cleanup();}
});
test("forward BUY quote observations use bid for mark and TP, never fill/PNL",()=>{
  const t=fixture();try{
    const state=verifiedOutcomeJournal(t.file);
    assert.equal(startOutcome(t.file,state,buy,epoch),true);
    assert.equal(startOutcome(t.file,state,buy,epoch),false);
    let at=later(15);
    assert.equal(observeOutcomes(t.file,state,snapshot(at,3780,3780.34),at),1);
    assert.equal(state.index.get(buy.id).lastKind,"QUOTE");
    at=later(30);
    assert.equal(observeOutcomes(t.file,state,snapshot(at,3789.76,3790.11),at),1);
    assert.equal(state.index.get(buy.id).lastKind,"TP_OBSERVED");
    assert.equal(observeOutcomes(t.file,state,snapshot(later(45),3780,3781),later(45)),0);
    const outcome=outcomeSummary(state,[buy],later(45));
    assert.equal(outcome.counts.TP_OBSERVED,1);
    assert.equal(outcome.results[0].status,"TP_OBSERVED");
    assert.equal(outcome.version,OUTCOME_VERSION);
    assert.ok(outcome.results[0].grossQuoteR>=1.6);
    assert.equal(outcome.realizedPnlAvailable,false);
    assert.equal(verifiedOutcomeJournal(t.file).rows.length,3);
  }finally{t.cleanup();}
});
test("BUY stop observed with bid, SELL stop/TP observed with ask",()=>{
  const t=fixture();try{
    const state=verifiedOutcomeJournal(t.file);
    startOutcome(t.file,state,buy,epoch);
    startOutcome(t.file,state,sell,epoch);
    let at=later(15);
    // same sample is negative for BUY; SELL uses higher Ask, not Bid.
    observeOutcomes(t.file,state,snapshot(at,3772.80,3781.0),at);
    assert.equal(state.index.get(buy.id).lastKind,"SL_OBSERVED");
    assert.equal(state.index.get(sell.id).lastKind,"QUOTE");
    at=later(30);
    observeOutcomes(t.file,state,snapshot(at,3768.70,3768.90),at);
    assert.equal(state.index.get(sell.id).lastKind,"TP_OBSERVED");
    assert.ok(quoteMarkR(state.index.get(sell.id).candidate,3768.70,3768.90)>1.6);
  }finally{t.cleanup();}
});
test("stale quote, wrong identity, and absent tick never create outcome evidence",()=>{
  const t=fixture();try{
    const state=verifiedOutcomeJournal(t.file);
    startOutcome(t.file,state,buy,epoch);
    let at=later(15);
    for(const altered of [
      {...snapshot(at,3795,3795.2),status:"STALE"},
      {...snapshot(at,3795,3795.2),broker:"BROKER_X"},
      {...snapshot(at,3795,3795.2),quote:{bid:3795,ask:3795.2,
        tickAt:new Date(at.valueOf()-20000).toISOString()}},
      null,
    ]){
      observeOutcomes(t.file,state,altered,at);
      assert.equal(state.rows.length,1);
    }
  }finally{t.cleanup();}
});
test(">45 second discontinuity yields DATA_GAP, not a fabricated win",()=>{
  const t=fixture();try{
    const state=verifiedOutcomeJournal(t.file);
    startOutcome(t.file,state,buy,epoch);
    observeOutcomes(t.file,state,snapshot(later(60),3800,3800.3),later(60));
    const result=outcomeSummary(state,[buy],later(60));
    assert.equal(result.counts.DATA_GAP,1);
    assert.equal(result.results[0].grossQuoteR,null);
    const restored=verifiedOutcomeJournal(t.file);
    assert.equal(restored.index.get(buy.id).lastKind,"DATA_GAP");
    assert.equal(restored.rows.length,2);
  }finally{t.cleanup();}
});
test("a 60m time-limit requires continuous sampled quotes, not unseen historical price path",()=>{
  const t=fixture();try{
    const state=verifiedOutcomeJournal(t.file);
    startOutcome(t.file,state,buy,epoch);
    for(let seconds=15;seconds<=3600;seconds+=15){
      const at=later(seconds);
      const count=observeOutcomes(t.file,state,snapshot(at,3780.0,3780.20),at);
      assert.equal(count,1);
    }
    const result=outcomeSummary(state,[buy],later(3600));
    assert.equal(result.counts.TIME_LIMIT,1);
    assert.ok(result.results[0].grossQuoteR>0&&result.results[0].grossQuoteR<1);
    assert.equal(verifiedOutcomeJournal(t.file).rows.length,241);
  }finally{t.cleanup();}
});
test("outcome ledger rejects edited marks and partial lines without auto-repair",()=>{
  const t=fixture();try{
    const state=verifiedOutcomeJournal(t.file);
    startOutcome(t.file,state,buy,epoch);
    const at=later(15);
    observeOutcomes(t.file,state,snapshot(at,3780.0,3780.2),at);
    const original=readFileSync(t.file,"utf8");
    writeFileSync(t.file,original.replace('"bid":3780','"bid":3900'));
    assert.throws(()=>verifiedOutcomeJournal(t.file),/INTEGRITY/);
    writeFileSync(t.file,original.trimEnd());
    assert.throws(()=>verifiedOutcomeJournal(t.file),/PARTIAL_LINE/);
    assert.equal(readFileSync(t.file,"utf8"),original.trimEnd());
  }finally{t.cleanup();}
});
test("restored observer index prevents a second START and keeps outcome journal isolated",()=>{
  const t=fixture();try{
    let state=verifiedOutcomeJournal(t.file);
    startOutcome(t.file,state,buy,epoch);
    state=verifiedOutcomeJournal(t.file);
    assert.equal(startOutcome(t.file,state,buy,later(5)),false);
    const at=later(15);
    observeOutcomes(t.file,state,snapshot(at,3780,3780.2),at);
    assert.equal(state.rows.length,2);
  }finally{t.cleanup();}
});
