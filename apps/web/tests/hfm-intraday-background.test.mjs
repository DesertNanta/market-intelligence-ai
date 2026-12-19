import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {request} from "node:http";
import {
  VERSION, FIRST_HASH, appendDecision, verifiedJournal, publicView, dayWita,
  allowedOrigin, localServer, pollOnce, cumulativeEvidence,
} from "../scripts/hfm-intraday-background.mjs";

const at=new Date("2026-12-08T05:45:32.000Z"); // 13:45 WITA
const close="2026-12-08T05:45:00.000Z";
const candidate={
  id:close+":BUY:M5_BREAKOUT",side:"BUY",pattern:"M5_BREAKOUT",
  confirmedM5AtUTC:close,observedAtUTC:at.toISOString(),
  expiresAtUTC:"2026-12-08T05:47:00.000Z",
  indicativeEntry:3778.55,stopLoss:3775.20,takeProfit:3783.91,
  riskPrice:3.35,riskRewardGross:1.6,spreadAtObservation:.20,
  atrM5:2.25,rsiM5:59.1,
  notes:["simulated synthetic fixture"],
};
function newJournal() {
  const dir=mkdtempSync(join(tmpdir(),"hfm-observer-test-"));
  const file=join(dir,"observer.jsonl");
  return {file,cleanup:()=>rmSync(dir,{recursive:true,force:true})};
}
function mockScan(status="CANDIDATE", atUTC=at.toISOString()) {
  return {
    status, reason:status==="WAIT"?"No M5 setup":"Synthetic closed M5 breakout",
    checkedAtUTC:atUTC,
    candidate:status==="CANDIDATE"?{...candidate,observedAtUTC:atUTC}:null,
  };
}
test("WITA calendar classification is independent of machine timezone",()=>{
  assert.equal(dayWita(new Date("2026-12-08T15:59:00Z")),"2026-12-08");
  assert.equal(dayWita(new Date("2026-12-08T16:00:00Z")),"2026-12-09");
});
test("append one decision per closed M5 bar, verify on restart, preserve hash chain",()=>{
  const t=newJournal();try{
    let state=verifiedJournal(t.file);
    assert.equal(state.lastHash,FIRST_HASH);
    assert.equal(appendDecision(t.file,state,mockScan(),close),true);
    assert.equal(appendDecision(t.file,state,mockScan(),close),false);
    assert.equal(state.rows.length,1);
    const restored=verifiedJournal(t.file);
    assert.equal(restored.rows.length,1);
    assert.equal(restored.lastHash,state.lastHash);
    const text=readFileSync(t.file,"utf8");
    assert.equal(text.trim().split("\n").length,1);
    assert.doesNotMatch(text,/password|balance|account_id/i);
  }finally{t.cleanup();}
});
test("tampering or truncated last line causes fail-closed without deleting record",()=>{
  const t=newJournal();try{
    const state=verifiedJournal(t.file);
    appendDecision(t.file,state,mockScan(),close);
    const original=readFileSync(t.file,"utf8");
    writeFileSync(t.file,original.replace("3778.55","3999.55"));
    assert.throws(()=>verifiedJournal(t.file),/INTEGRITY_FAILED/);
    writeFileSync(t.file,original.trimEnd());
    assert.throws(()=>verifiedJournal(t.file),/PARTIAL_LINE/);
    assert.equal(readFileSync(t.file,"utf8"),original.trimEnd());
  }finally{t.cleanup();}
});
test("daily overview derives rejection counts and never shows expired candidate",()=>{
  const t=newJournal();try{
    const state=verifiedJournal(t.file);
    appendDecision(t.file,state,mockScan(),close);
    const live=publicView(state,{status:"SOURCE_VALID",checkedAtUTC:at.toISOString()},at);
    assert.equal(live.candidatesToday,1);
    assert.equal(live.scannedM5Bars,1);
    assert.equal(live.activeCandidate.side,"BUY");
    assert.equal(live.tradeReady,false);
    assert.equal(live.version,VERSION);
    const older=new Date("2026-12-08T05:50:00Z");
    const stale=publicView(state,{status:"SOURCE_VALID",checkedAtUTC:at.toISOString()},older);
    assert.equal(stale.activeCandidate,null);
    assert.equal(stale.dataReady,false);
    assert.equal(stale.candidatesToday,1);
    const next=new Date("2026-12-08T16:01:00Z");
    const nextDay=publicView(state,{status:"SOURCE_VALID",checkedAtUTC:next.toISOString()},next);
    assert.equal(nextDay.candidatesToday,0);
    assert.equal(nextDay.history.length,0);
  }finally{t.cleanup();}
});
test("WAIT reason distribution is observed per candle and never invents 10 entries",()=>{
  const t=newJournal();try{
    const state=verifiedJournal(t.file);
    appendDecision(t.file,state,mockScan("WAIT"),close);
    const nextClose="2026-12-08T05:50:00Z";
    appendDecision(t.file,state,mockScan("WAIT","2026-12-08T05:50:20.000Z"),nextClose);
    const result=publicView(state,{status:"SOURCE_VALID",checkedAtUTC:"2026-12-08T05:50:20Z"},
      new Date("2026-12-08T05:50:20Z"));
    assert.equal(result.candidatesToday,0);
    assert.equal(result.waitsToday,2);
    assert.equal(result.rejectionReasons[0].count,2);
    assert.equal(result.latestDecision.status,"WAIT");
  }finally{t.cleanup();}
});
test("reject stale/window-mismatched candidate rather than append a fabricated order",()=>{
  const t=newJournal();try{
    const state=verifiedJournal(t.file);
    assert.throws(()=>appendDecision(t.file,state,
      mockScan("CANDIDATE","2026-12-08T05:50:40Z"),close),/INVALID_OBSERVATION/);
    const altered=mockScan();
    altered.candidate={...candidate,confirmedM5AtUTC:"2026-12-08T05:40:00Z"};
    assert.throws(()=>appendDecision(t.file,state,altered,close),/INVALID_OBSERVATION/);
    assert.equal(state.rows.length,0);
  }finally{t.cleanup();}
});
test("observer never treats another website as trusted loopback origin",()=>{
  assert.equal(allowedOrigin("http://localhost:3000"),true);
  assert.equal(allowedOrigin("https://evil.example"),false);
  assert.equal(allowedOrigin("http://localhost:3000.evil.example"),false);
  assert.equal(allowedOrigin(null),false);
});
function makeRequest(port,pathname,headers={},method="GET") {
  return new Promise((ok,fail)=>{
    const req=request({hostname:"127.0.0.1",port,path:pathname,method,
      headers:{"Host":"127.0.0.1:8766",...headers}}, res=>{
      const parts=[];
      res.on("data",b=>parts.push(b));
      res.on("end",()=>ok({status:res.statusCode,headers:res.headers,
        data:parts.length?JSON.parse(Buffer.concat(parts).toString("utf8")):null}));
    });
    req.on("error",fail);
    req.end();
  });
}
test("GET local API is read-only, browser origin restricted and output sanitized",async()=>{
  const server=localServer({rows:[],lastHash:FIRST_HASH},
    ()=>({status:"SOURCE_UNAVAILABLE",reason:"WAIT",checkedAtUTC:new Date().toISOString()}));
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  try{
    const port=server.address().port;
    const good=await makeRequest(port,"/v1/intraday",{"Origin":"http://localhost:3000"});
    assert.equal(good.status,200);
    assert.equal(good.data.tradeReady,false);
    assert.equal(good.data.dataReady,false);
    assert.equal(good.data.candidatesToday,0);
    assert.equal(good.headers["access-control-allow-origin"],"http://localhost:3000");
    const bad=await makeRequest(port,"/v1/intraday",{"Origin":"https://evil.example"});
    assert.equal(bad.status,403);
    const posted=await makeRequest(port,"/v1/intraday",{},"POST");
    assert.equal(posted.status,405);
    const wrongHost=await makeRequest(port,"/v1/intraday",{"Host":"example.com"});
    assert.equal(wrongHost.status,403);
  }finally{await new Promise(ok=>server.close(ok));}
});
test("unavailable bridge never creates fake setup, stays monitor WAIT",async()=>{
  const t=newJournal();try{
    const state=verifiedJournal(t.file);
    const health={};
    await pollOnce(state,health,t.file,async()=>{throw Error("synthetic offline");},at);
    assert.equal(health.status,"SOURCE_UNAVAILABLE");
    assert.equal(state.rows.length,0);
  }finally{t.cleanup();}
});

test("cumulative M5 evidence preserves multi-day WAIT, candidates and quote uncertainty",()=>{
  const data={rows:[
    {dayWita:"2026-12-07",decision:"WAIT",reason:"No alignment"},
    {dayWita:"2026-12-07",decision:"CANDIDATE",candidate:{id:"old"}},
    {dayWita:"2026-12-08",decision:"CANDIDATE",candidate:{id:"tp"}},
    {dayWita:"2026-12-08",decision:"CANDIDATE",candidate:{id:"gap"}},
    {dayWita:"2026-12-08",decision:"WAIT",reason:"Spread"},
  ]};
  const outcome={index:new Map([
    ["tp",{finished:true,lastKind:"TP_OBSERVED"}],
    ["gap",{finished:true,lastKind:"DATA_GAP"}],
  ])};
  const r=cumulativeEvidence(data,outcome);
  assert.equal(r.scannedM5Bars,5);
  assert.equal(r.candidates,3);
  assert.equal(r.waits,2);
  assert.equal(r.counts.TP_OBSERVED,1);
  assert.equal(r.counts.DATA_GAP,1);
  assert.equal(r.counts.NOT_MONITORED,1);
  assert.equal(r.realizedPnlAvailable,false);
  assert.equal(r.tradeReady,false);
  assert.equal(r.counts.TP_OBSERVED+r.counts.SL_OBSERVED,1);
  assert.deepEqual(cumulativeEvidence(data,null).counts,
    {...r.counts,NOT_MONITORED:3,TP_OBSERVED:0,DATA_GAP:0});
  assert.equal(data.rows.length,5);
});
test("local M5 API exposes cumulative evidence but never a trade-ready flag",()=>{
  const state={rows:[{dayWita:"2026-12-08",decision:"WAIT",reason:"No setup"}],
    lastHash:FIRST_HASH};
  const view=publicView(state,{status:"SOURCE_VALID",checkedAtUTC:at.toISOString()},at);
  assert.equal(view.evidence.scannedM5Bars,1);
  assert.equal(view.evidence.waits,1);
  assert.equal(view.evidence.candidates,0);
  assert.equal(view.evidence.tradeReady,false);
  assert.equal(view.tradeReady,false);
});
