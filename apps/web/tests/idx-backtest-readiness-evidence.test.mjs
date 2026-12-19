import test from "node:test";
import assert from "node:assert/strict";
import { assessEodBacktestReadiness } from "../src/lib/idx-backtest-readiness.ts";
import { runIdxEmaBacktest } from "../src/lib/idx-eod-backtest.ts";
import { evaluateIdxEmaHoldout } from "../src/lib/idx-backtest-holdout.ts";
import { createReproducibleBacktestEvidence } from "../src/lib/idx-backtest-evidence.ts";

function candles(n = 165) {
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0,10);
    const close = 100 + i * .03;
    return { date, open: close - .5, high: close + 3,
      low: close - 3, close, volume: 1000+i };
  });
}
function source(bars) {
  const last=bars.at(-1);
  return {symbol:"BBCA",source:"EODHD",currency:"IDR",
    pricing:"UNADJUSTED_OHLC",isRealtime:false,
    lastTradingDate:last.date,close:last.close};
}
const now = bars => new Date(Date.parse(bars.at(-1).date+"T00:00:00Z")+86400000);
const costs={startingCapitalIDR:1_000_000,buyFeePercent:.15,sellFeePercent:.25,slippagePercent:.1};
const codes = (r)=>r.findings.map(x=>x.code);

test("ordinary, properly dated EOD bars pass preflight without hiding normal overnight fluctuations",()=>{
  const b=candles();
  const result=assessEodBacktestReadiness(b,source(b),now(b));
  assert.equal(result.status,"READY");
  assert.equal(result.totalFindings,0);
  assert.equal(result.checkedCandles,165);
  assert.equal(result.scope,"UNADJUSTED_EOD_INTEGRITY_NOT_CORPORATE_ACTION_VERIFICATION");
});

test("one historical 25 percent gap is REVIEW for possible corporate actions, never silently modified",()=>{
  const b=candles();
  const record=JSON.stringify(b);
  const idx=55;
  b[idx]={...b[idx],open:175,high:179,low:170,close:175};
  const before=JSON.stringify(b);
  const result=assessEodBacktestReadiness(b,source(b),now(b));
  assert.equal(result.status,"REVIEW");
  assert.ok(codes(result).includes("EXTREME_CLOSE_MOVE"));
  assert.ok(codes(result).includes("EXTREME_OPEN_GAP"));
  assert.equal(JSON.stringify(b),before);
  assert.notEqual(JSON.stringify(b),record);
});

test("gap flags identify only >9 calendar-day intervals without declaring exchange sessions missing",()=>{
  const b=candles();
  const g=[...b.slice(0,30), ...b.slice(43)];
  const readiness=assessEodBacktestReadiness(g,source(g),now(g));
  assert.equal(readiness.status,"REVIEW");
  assert.ok(codes(readiness).includes("LONG_CALENDAR_INTERVAL"));
  assert.equal(readiness.findings.find(f=>f.code==="LONG_CALENDAR_INTERVAL").severity,"REVIEW");
});

test("invalid OHLC, duplicate chronology, future dates and mismatched report all BLOCK",()=>{
  const b=candles();
  const cases=[
    [...b.slice(0,35),{...b[35],high:0},...b.slice(36)],
    [...b.slice(0,35),{...b[35],date:b[34].date},...b.slice(36)],
    [...b.slice(0,35),{...b[35],volume:-1},...b.slice(36)],
  ];
  for(const c of cases){
    assert.equal(assessEodBacktestReadiness(c,source(c),now(c)).status,"BLOCKED");
  }
  assert.equal(assessEodBacktestReadiness(b,{...source(b),close:999},now(b)).status,"BLOCKED");
  assert.equal(assessEodBacktestReadiness(b,{...source(b),currency:"USD"},now(b)).status,"BLOCKED");
  assert.equal(assessEodBacktestReadiness(b,source(b),new Date("2025-12-01T00:00:00Z")).status,"BLOCKED");
});

test("short history BLOCKS; a stale 2-week-old valid price is REVIEW not a fake provider defect",()=>{
  const b=candles();
  assert.equal(assessEodBacktestReadiness(b.slice(0,59),source(b.slice(0,59)),now(b)).status,"BLOCKED");
  const stale=new Date(Date.parse(b.at(-1).date+"T00:00:00Z")+14*86400000);
  const r=assessEodBacktestReadiness(b,source(b),stale);
  assert.equal(r.status,"REVIEW");
  assert.ok(codes(r).includes("STALE_EOD"));
});

test("versioned evidence contains only simulation context; no session/user ID or API token",()=>{
  const b=candles();
  const provenance=source(b);
  const readiness=assessEodBacktestReadiness(b,provenance,now(b));
  const backtest=runIdxEmaBacktest(b,costs);
  const holdout=evaluateIdxEmaHoldout(b,costs);
  const evidence=createReproducibleBacktestEvidence(
    provenance,costs,readiness,backtest,holdout,new Date("2026-12-03T06:00:00Z"));
  assert.equal(evidence.format,"MARKET_INTELLIGENCE_IDX_BACKTEST_EVIDENCE_V1");
  assert.equal(evidence.generatedAt,"2026-12-03T06:00:00.000Z");
  assert.equal(evidence.researchOnly,true);
  assert.deepEqual(evidence.input.feesAndSlippage,costs);
  assert.equal(evidence.strategy.equityCurve.at(-1).date,b.at(-1).date);
  assert.equal(evidence.chronologicalHoldout.status,"AVAILABLE");
  const text=JSON.stringify(evidence);
  assert.ok(!/sessionCookie|api_token|EODHD_API_TOKEN|user_id|supabaseToken/i.test(text));
});

test("evidence export rejects blocked, inconsistent report, capital or invalid export clock",()=>{
  const b=candles(), origin=source(b);
  const ready=assessEodBacktestReadiness(b,origin,now(b));
  const result=runIdxEmaBacktest(b,costs);
  const split=evaluateIdxEmaHoldout(b,costs);
  assert.throws(()=>createReproducibleBacktestEvidence(origin,costs,
    {...ready,status:"BLOCKED"},result,split),/gagal pemeriksaan/);
  assert.throws(()=>createReproducibleBacktestEvidence({...origin,source:"UNKNOWN"},costs,
    ready,result,split),/Metadata/);
  assert.throws(()=>createReproducibleBacktestEvidence(origin,
    {...costs,startingCapitalIDR:2_000_000},ready,result,split),/Snapshot/);
  assert.throws(()=>createReproducibleBacktestEvidence(origin,costs,
    ready,result,split,new Date("invalid")) ,/Tanggal ekspor/);
});
