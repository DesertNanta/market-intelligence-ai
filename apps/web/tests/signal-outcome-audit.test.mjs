import test from "node:test";
import assert from "node:assert/strict";
import { generateConditionalEodPlan } from "../src/lib/conditional-trade-plan.ts";
import { inspectCandleQuality } from "../src/lib/eod-chart-quality.ts";
import { auditConditionalPlanHistory, inspectNextSessionOutcome } from "../src/lib/signal-outcome-audit.ts";

function fixture(drift, length = 120, base = 2700) {
  return Array.from({ length }, (_, i) => {
    const epoch = Date.UTC(2026,7,5+i);
    const close = base + drift*i + 10*Math.sin(i*.9);
    return { time: new Date(epoch).toISOString(), epoch,
      open: close-.5, high: close+15, low: close-15, close, volume: 100000+i };
  });
}
function planOf(market, candles) {
  const last = candles.at(-1);
  const now = new Date(last.time.slice(0,10)+"T12:00:00.000Z");
  return generateConditionalEodPlan(market,
    market==="IDX" ? "BBCA" : "XAUUSD",
    candles, inspectCandleQuality(candles), now);
}
function nextBar(plan, {open,high,low,close}) {
  const epoch = Date.parse("2026-12-03T00:00:00.000Z");
  return { time: new Date(epoch).toISOString(), epoch,open,high,low,close,volume:null };
}
const buy = planOf("XAUUSD",fixture(1.5));
const sell = planOf("XAUUSD",fixture(-1.5));
const idxExit = planOf("IDX",fixture(-1.5));
assert.equal(buy.decision,"BUY");
assert.equal(sell.decision,"SELL");
assert.equal(idxExit.stockExitAlert?.direction,"SELL_TO_EXIT_ONLY");

test("untriggered long breakout is not retroactively called a trade or loss",()=>{
  const e=buy.mainSetup.entry;
  const next=nextBar(buy,{open:e-2,high:e-.1,low:e-3,close:e-1});
  const r=inspectNextSessionOutcome(buy,next);
  assert.equal(r.status,"NO_TRIGGER");
  assert.equal(r.signalDate,buy.referenceDate);
  assert.equal(r.followingSessionDate,"2026-12-03");
  assert.equal(r.positionMeaning,"XAUUSD_BUY_LONG");
});

test("BUY TP1 and TP2 ranges are distinguishable, without claiming fills",()=>{
  const {entry,stopLoss,takeProfit1,takeProfit2}=buy.mainSetup;
  const base=entry-.3;
  const a=inspectNextSessionOutcome(buy,nextBar(buy,{
    open:base,high:(takeProfit1+takeProfit2)/2,low:Math.max(stopLoss+1,entry-1),close:entry+.2,
  }));
  const b=inspectNextSessionOutcome(buy,nextBar(buy,{
    open:base,high:takeProfit2+.5,low:Math.max(stopLoss+1,entry-1),close:entry+.2,
  }));
  assert.equal(a.status,"TP1_RANGE_TOUCHED");
  assert.equal(b.status,"TP2_RANGE_TOUCHED");
  assert.ok(a.note.includes("bukan bukti fill"));
});

test("SELL XAUUSD evaluates downward TP touch rather than long-only logic",()=>{
  const {entry,stopLoss,takeProfit2}=sell.mainSetup;
  const next=nextBar(sell,{open:entry+.5,high:Math.min(stopLoss-1,entry+1),
    low:takeProfit2-.5,close:entry-.5});
  const outcome=inspectNextSessionOutcome(sell,next);
  assert.equal(outcome.status,"TP2_RANGE_TOUCHED");
  assert.equal(outcome.positionMeaning,"XAUUSD_SELL_SHORT");
  assert.equal(outcome.decision,"SELL");
});

test("gap through BUY entry is never assumed to fill at hypothetical entry",()=>{
  const e=buy.mainSetup.entry;
  const outcome=inspectNextSessionOutcome(buy,nextBar(buy,{
    open:e+3,high:e+4,low:e+1,close:e+2,
  }));
  assert.equal(outcome.status,"OPEN_GAP_UNPRICED");
});

test("if breakout occurs intraday and SL could precede entry, mark ambiguity",()=>{
  const {entry,stopLoss}=buy.mainSetup;
  const outcome=inspectNextSessionOutcome(buy,nextBar(buy,{
    open:entry-2,high:entry+.25,low:stopLoss-1,close:entry-.1,
  }));
  assert.equal(outcome.status,"AMBIGUOUS_INTRABAR");
  assert.ok(outcome.note.includes("sebelum"));
});

test("same-bar SL and TP touches are ambiguous even when entry begins at open",()=>{
  const {entry,stopLoss,takeProfit1}=buy.mainSetup;
  const outcome=inspectNextSessionOutcome(buy,nextBar(buy,{
    open:entry,high:takeProfit1+1,low:stopLoss-1,close:entry,
  }));
  assert.equal(outcome.status,"AMBIGUOUS_INTRABAR");
});

test("opening at entry followed only by SL in range is observed stop touch (not realized loss)",()=>{
  const {entry,stopLoss,takeProfit1}=buy.mainSetup;
  const outcome=inspectNextSessionOutcome(buy,nextBar(buy,{
    open:entry,high:Math.min(takeProfit1-.1,entry+2),low:stopLoss-.5,close:entry-1,
  }));
  assert.equal(outcome.status,"STOP_RANGE_TOUCHED");
});

test("entry range touch without either TP or SL is unresolved, not a win",()=>{
  const {entry,stopLoss,takeProfit1}=buy.mainSetup;
  const outcome=inspectNextSessionOutcome(buy,nextBar(buy,{
    open:entry-.5,high:Math.min(takeProfit1-1,entry+.5),
    low:Math.max(stopLoss+1,entry-.7),close:entry+.2,
  }));
  assert.equal(outcome.status,"ENTRY_RANGE_ONLY");
});

test("IDX SELL / EXIT is counted only as exit-level observation, never profitable short",()=>{
  const threshold=idxExit.stockExitAlert.belowPrice;
  const outcome=inspectNextSessionOutcome(idxExit,nextBar(idxExit,{
    open:threshold+3,high:threshold+5,low:threshold-1,close:threshold+1,
  }));
  assert.equal(outcome.status,"EXIT_ALERT_RANGE_TOUCHED");
  assert.equal(outcome.positionMeaning,"IDX_SELL_EXIT_ONLY");
  assert.equal(outcome.decision,"SELL");
  assert.ok(outcome.note.includes("bukan bukti order"));
});

test("invalid or same-date next EOD cannot become an outcome",()=>{
  const {entry}=buy.mainSetup;
  const valid=nextBar(buy,{open:entry-.5,high:entry+.3,low:entry-2,close:entry});
  assert.throws(()=>inspectNextSessionOutcome(buy,{
    ...valid,time:buy.referenceDate+"T00:00:00.000Z",
    epoch:Date.parse(buy.referenceDate+"T00:00:00.000Z"),
  }),/tidak valid/);
  assert.throws(()=>inspectNextSessionOutcome(buy,{...valid,high:0}),/tidak valid/);
});

test("historical audit uses at most 120 completed next-session observations and no live open plan",()=>{
  const rows=fixture(-1.5,185);
  const audit=auditConditionalPlanHistory("XAUUSD","XAUUSD",rows);
  assert.equal(audit.version,"EOD_NEXT_SESSION_RANGE_AUDIT_V1");
  assert.equal(audit.evaluatedSignalDates,120);
  assert.ok(audit.qualifyingPlans>0);
  assert.ok(audit.observations.length<=12);
  assert.ok(audit.observations.every(x=>x.followingSessionDate<=rows.at(-1).time.slice(0,10)));
  assert.equal(Object.values(audit.outcomes).reduce((a,b)=>a+b,0),audit.qualifyingPlans);
  assert.ok(!("winRatePct" in audit));
  assert.ok(audit.limitations.some(x=>x.includes("probabilitas")));
});

test("future candles cannot alter an earlier issued plan or its already observed outcome",()=>{
  const rows=fixture(-1.5,120);
  const n1=fixture(-1.5,121).at(-1);
  const originalNext=fixture(-1.5,122).at(-1);
  const n2={...originalNext,close:originalNext.open,high:originalNext.high+5};
  const prior=auditConditionalPlanHistory("XAUUSD","XAUUSD",[...rows,n1]);
  const later=auditConditionalPlanHistory("XAUUSD","XAUUSD",[...rows,n1,n2]);
  const day=rows.at(-1).time.slice(0,10);
  const old=prior.observations.find(x=>x.signalDate===day);
  const again=later.observations.find(x=>x.signalDate===day);
  assert.ok(old);
  assert.deepEqual(old,again);
});

test("audit never changes provider OHLC data or exports any user session",()=>{
  const rows=fixture(-1.5,115);
  const serialized=JSON.stringify(rows);
  const audit=auditConditionalPlanHistory("IDX","BBCA",rows);
  assert.equal(JSON.stringify(rows),serialized);
  assert.equal(audit.market,"IDX");
  assert.equal(audit.researchOnly,true);
  assert.ok(!/EODHD_API_TOKEN|supabase_user_id|session_cookie/.test(JSON.stringify(audit)));
});
