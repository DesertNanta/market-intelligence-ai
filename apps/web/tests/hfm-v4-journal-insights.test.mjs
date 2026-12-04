import test from "node:test";
import assert from "node:assert/strict";
import {HFM_V4_VERSION} from "../src/lib/hfm-v4-paper-signal.ts";
import {
  planV4JournalRestore,v4SessionInsights,
} from "../src/lib/hfm-v4-journal-insights.ts";
import {v4ForwardStats} from "../src/lib/hfm-v4-forward-journal.ts";

const accountId="123e4567-e89b-12d3-a456-426614174000";
const otherAccount="123e4567-e89b-12d3-a456-426614174001";

function row(capturedAt,side="BUY",outcome="PENDING"){
  const time=Date.parse(capturedAt);
  const candleAt=new Date(time-5*60_000).toISOString();
  const quoteAt=new Date(time-1000).toISOString();
  const reviewedAt=new Date(time+120_000).toISOString();
  const exitPrice=side==="BUY"?3788:3752;
  return {
    id:HFM_V4_VERSION+"|"+candleAt+"|"+side,
    strategy:HFM_V4_VERSION,symbol:"XAUUSDc",
    capturedAt,quoteAt,candleAt,side,
    entry:3772,stopLoss:side==="BUY"?3768:3777,
    takeProfit:side==="BUY"?3788:3752,
    spread:.34,plannedRr:4,outcome,
    ...(outcome==="REVIEWED"?{exitPrice,reviewedAt,pnlR:4}:{}),
    ...(outcome==="SKIPPED"?{reviewedAt}:{}),
  };
}
const backup=(records,account=accountId)=>JSON.stringify({
  schema:"HFM_V4_FORWARD_PAPER_LOCAL_V1",
  accountId:account,exportedAt:"2026-12-04T15:00:00.000Z",
  records,
});

test("WITA session windows are fixed to UTC+08 across midnight and include empty slots",()=>{
  const entries=[
    row("2026-12-03T21:59:00.000Z"), // 05:59 WITA (outside)
    row("2026-12-03T22:00:00.000Z"), // 06:00 WITA
    row("2026-12-04T01:59:00.000Z"), // 09:59 WITA
    row("2026-12-04T02:00:00.000Z","SELL","REVIEWED"), // 10:00 WITA
    row("2026-12-04T06:00:00.000Z","BUY","REVIEWED"), // 14:00 WITA
    row("2026-12-04T10:00:00.000Z"), // 18:00 WITA
    row("2026-12-04T14:00:00.000Z"), // 22:00 WITA (outside)
  ];
  const result=v4SessionInsights(entries);
  assert.deepEqual(result.map(r=>r.label),[
    "06.00–10.00","10.00–14.00","14.00–18.00","18.00–22.00",
  ]);
  assert.deepEqual(result.map(r=>r.signals),[2,1,1,1]);
  assert.deepEqual(result.map(r=>r.stats.reviewed),[0,1,1,0]);
  assert.equal(result[1].stats.winRate,1);
  assert.equal(result[1].stats.netR,4);
  assert.equal(v4SessionInsights([]).every(r=>r.signals===0),true);
});

test("session metrics distinguish observed TP/SL from reported trading outcomes",()=>{
  const one=row("2026-12-04T04:00:00.000Z");
  const two=row("2026-12-04T04:05:00.000Z","SELL");
  one.levelTouch={kind:"TP",at:"2026-12-04T04:00:30.000Z",
    quotePrice:3790,gapDetected:false};
  two.levelTouch={kind:"SL",at:"2026-12-04T04:05:30.000Z",
    quotePrice:3780,gapDetected:true};
  const result=v4SessionInsights([one,two])[1];
  assert.equal(result.signals,2);
  assert.equal(result.stats.reviewed,0);
  assert.equal(result.stats.winRate,null);
  assert.equal(result.tpTouched,1);
  assert.equal(result.slTouched,1);
  assert.equal(result.withDataGap,1);
});

test("backup restore is all-or-nothing and preserves current manual reviewed outcomes",()=>{
  const current=row("2026-12-04T02:00:00.000Z","BUY","REVIEWED");
  const duplicate={...current,outcome:"PENDING"};
  delete duplicate.exitPrice;delete duplicate.reviewedAt;delete duplicate.pnlR;
  const added=row("2026-12-04T02:05:00.000Z","SELL","PENDING");
  const plan=planV4JournalRestore([current],backup([duplicate,added]),accountId);
  assert.equal(plan.added,1);
  assert.equal(plan.alreadyPresent,1);
  assert.equal(plan.records.length,2);
  assert.deepEqual(plan.records[0],current);
  assert.equal(v4ForwardStats(plan.records).reviewed,1);
  assert.equal(plan.legacyWithoutAccountId,false);
  assert.equal(plan.records[1].side,"SELL");
});

test("new backup cannot be restored into another logged-in account",()=>{
  const records=[row("2026-12-04T04:00:00.000Z")];
  assert.throws(()=>planV4JournalRestore([],backup(records,otherAccount),accountId),
    /akun login lain/);
});

test("older V4 backup without account metadata remains recoverable via explicit import",()=>{
  const records=[row("2026-12-04T04:00:00.000Z")];
  const legacy=JSON.stringify({schema:"HFM_V4_FORWARD_PAPER_LOCAL_V1",records});
  const result=planV4JournalRestore([],legacy,accountId);
  assert.equal(result.added,1);
  assert.equal(result.legacyWithoutAccountId,true);
});

test("restore rejects malformed, wrong schema/version, duplicates and bad levels",()=>{
  const valid=row("2026-12-04T04:00:00.000Z");
  const invalids=[
    "{not-json",
    "[]",
    backup([]),
    JSON.stringify({schema:"OTHER",records:[valid]}),
    backup([valid,valid]),
    backup([{...valid,strategy:"OTHER_V4"}]),
    backup([{...valid,stopLoss:3780}]),
    backup([{...valid,quoteAt:"2026-12-04T02:00:00.000Z"}]),
    backup([{...valid,outcome:"REVIEWED",reviewedAt:valid.capturedAt,exitPrice:3790}]),
    backup([{...valid,levelTouch:{
      kind:"TP",at:"2026-12-04T04:00:30.000Z",
      quotePrice:3773,gapDetected:false,
    }}]),
    "x".repeat(4_000_001),
  ];
  for(const raw of invalids){
    assert.throws(()=>planV4JournalRestore([],raw,accountId),
      undefined,raw.slice(0,90));
  }
});

test("restore accepts correctly observed price touches but never counts them as wins",()=>{
  const record=row("2026-12-04T04:00:00.000Z");
  record.levelTouch={kind:"TP",at:"2026-12-04T04:00:30.000Z",
    quotePrice:3789,gapDetected:true};
  const output=planV4JournalRestore([],backup([record]),accountId);
  assert.equal(output.records[0].levelTouch.kind,"TP");
  assert.equal(output.records[0].levelTouch.gapDetected,true);
  assert.equal(v4ForwardStats(output.records).winRate,null);
});
