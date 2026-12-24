import test from "node:test";
import assert from "node:assert/strict";
import {generateConditionalEodPlan} from "../src/lib/conditional-trade-plan.ts";
import {inspectCandleQuality} from "../src/lib/eod-chart-quality.ts";
import {
  createSavedSignalSnapshot,readSavedSignalSnapshot,
  evaluateSavedSignalSnapshot,normalizeSignalTarget,signalKey,
  maximumSavedSignals,signalPrefix,
} from "../src/lib/saved-signal-lifecycle.ts";

const time=new Date("2026-12-03T06:00:00.000Z");
const data=(drift=1.5,length=120)=>{
  return Array.from({length},(_,i)=>{
    const epoch=Date.UTC(2026,7,5+i);
    const close=2600+drift*i+10*Math.sin(i*.9);
    return {time:new Date(epoch).toISOString(),epoch,open:close-.5,
      high:close+15,low:close-15,close,volume:100000+i};
  });
};
const plan=(market="IDX",drift=1.5)=>{
  const rows=data(drift);
  return generateConditionalEodPlan(market,market==="IDX"?"BBCA":"XAUUSD",
    rows,inspectCandleQuality(rows),time);
};

test("only strict authenticated-server target aliases are accepted",()=>{
  assert.deepEqual(normalizeSignalTarget({market:"IDX",symbol:"BBCA"}),{market:"IDX",symbol:"BBCA"});
  assert.deepEqual(normalizeSignalTarget({market:"XAUUSD",symbol:"XAUUSD"}),
    {market:"XAUUSD",symbol:"XAUUSD"});
  for(const target of [
    {market:"IDX",symbol:"BBCA.JK"},{market:"IDX",symbol:"bbca"},
    {market:"IDX",symbol:"../../etc"},{market:"XAUUSD",symbol:"PAXG"},
    {market:"USDJPY",symbol:"XAUUSD"},null,{market:"IDX",symbol:""},
  ])assert.equal(normalizeSignalTarget(target),null);
  assert.equal(signalKey("IDX","BBCA","2026-12-02"),
    signalPrefix+"IDX:BBCA:2026-12-02");
  assert.throws(()=>signalKey("IDX","BBCA","2026-02-30"));
  assert.equal(maximumSavedSignals,40);
});

test("saves an actionable IDX BUY plan with pinned date/levels and no account IDs",()=>{
  const p=plan();
  assert.equal(p.decision,"BUY");
  const snapshot=createSavedSignalSnapshot(p,time);
  assert.equal(snapshot.market,"IDX");
  assert.equal(snapshot.symbol,"BBCA");
  assert.equal(snapshot.plan.referenceDate,p.referenceDate);
  assert.deepEqual(snapshot.plan.mainSetup,p.mainSetup);
  assert.equal(snapshot.observation,null);
  assert.equal(snapshot.lastCheckedAt,null);
  assert.equal(snapshot.savedAt,time.toISOString());
  assert.deepEqual(readSavedSignalSnapshot(JSON.parse(JSON.stringify(snapshot))),snapshot);
  assert.ok(!/user_id|service_role|api_token|session_cookie/.test(JSON.stringify(snapshot)));
});

test("XAUUSD SELL short is saved as hypothetical research, whereas BEI SELL remains exit only",()=>{
  const gold=plan("XAUUSD",-1.5);
  const stock=plan("IDX",-1.5);
  assert.equal(gold.decision,"SELL");
  assert.equal(stock.decision,"SELL");
  const g=createSavedSignalSnapshot(gold,time);
  const s=createSavedSignalSnapshot(stock,time);
  assert.equal(g.plan.mainSetup.direction,"SELL");
  assert.equal(s.plan.mainSetup,null);
  assert.equal(s.plan.stockExitAlert.direction,"SELL_TO_EXIT_ONLY");
  assert.equal(s.plan.stockExitAlert.takeProfit,null);
});

test("WAIT, veto, invalid prices or invalid timestamp never produce a saved trade record",()=>{
  const base=plan();
  for(const p of [
    {...base,decision:"WAIT",mainSetup:null},
    {...base,vetoes:["bad candle"]},
    {...base,mainSetup:{...base.mainSetup,entry:NaN}},
    {...base,mainSetup:{...base.mainSetup,stopLoss:base.mainSetup.entry+10}},
    {...base,referenceDate:"2026-02-30"},
    {...base,source:"BROKER"},
  ])assert.throws(()=>createSavedSignalSnapshot(p,time));
  assert.throws(()=>createSavedSignalSnapshot(base,new Date("invalid")));
});

test("untrusted JSON must not change symbol, date, source or valid plan direction",()=>{
  const snapshot=createSavedSignalSnapshot(plan(),time);
  const bad=[
    {...snapshot,key:"signalmonitorv1:IDX:TLKM:2026-12-02"},
    {...snapshot,symbol:"TLKM"},
    {...snapshot,market:"XAUUSD"},
    {...snapshot,plan:{...snapshot.plan,source:"MT5"}},
    {...snapshot,plan:{...snapshot.plan,decision:"SELL"}},
    {...snapshot,lastCheckedAt:"yesterday"},
    {...snapshot,observation:{signalDate:"2026-12-02",followingSessionDate:"2026-12-01",entry:99}},
  ];
  for(const x of bad)assert.equal(readSavedSignalSnapshot(x),null);
});

test("when no next EOD candle exists the record stays pending, not guessed expired or profitable",()=>{
  const original=createSavedSignalSnapshot(plan(),time);
  const reviewed=evaluateSavedSignalSnapshot(original,data(),new Date("2026-12-03T07:00:00Z"));
  assert.equal(reviewed.observation,null);
  assert.equal(reviewed.lastCheckedAt,"2026-12-03T07:00:00.000Z");
  assert.deepEqual(original.plan,reviewed.plan);
  assert.equal(original.lastCheckedAt,null);
});

test("only the FIRST following EOD candle evaluates a pinned BUY setup (no lookahead)",()=>{
  const bars=data();
  const firstEpoch=Date.UTC(2026,11,3);
  const planSnapshot=createSavedSignalSnapshot(plan(),time);
  const entry=planSnapshot.plan.mainSetup.entry;
  const first={time:new Date(firstEpoch).toISOString(),epoch:firstEpoch,
    open:entry-2,high:entry-.5,low:entry-4,close:entry-1,volume:1000};
  const secondEpoch=Date.UTC(2026,11,4);
  const second={time:new Date(secondEpoch).toISOString(),epoch:secondEpoch,
    open:entry+200,high:entry+240,low:entry+180,close:entry+220,volume:1000};
  const later=evaluateSavedSignalSnapshot(planSnapshot,[...bars,first,second]);
  const earlier=evaluateSavedSignalSnapshot(planSnapshot,[...bars,first]);
  assert.equal(later.observation.status,"NO_TRIGGER");
  assert.deepEqual(later.observation,earlier.observation);
  assert.equal(later.observation.followingSessionDate,first.time.slice(0,10));
  assert.equal(later.plan.referenceDate,planSnapshot.plan.referenceDate);
});

test("gap through XAUUSD SELL entry is not treated as filled at hypothetical price",()=>{
  const p=plan("XAUUSD",-1.5);
  const record=createSavedSignalSnapshot(p,time);
  const epoch=Date.UTC(2026,11,3);
  const entry=p.mainSetup.entry;
  const next={time:new Date(epoch).toISOString(),epoch,
    open:entry-15,high:entry-10,low:entry-25,close:entry-20,volume:null};
  const observed=evaluateSavedSignalSnapshot(record,[...data(-1.5),next]);
  assert.equal(observed.observation.status,"OPEN_GAP_UNPRICED");
  assert.equal(observed.observation.positionMeaning,"XAUUSD_SELL_SHORT");
  assert.equal(observed.plan.mainSetup.entry,entry);
});

test("snapshot evaluation remains read-only with no mutation or fabricated win rate",()=>{
  const bars=data();
  const b=JSON.stringify(bars);
  const saved=createSavedSignalSnapshot(plan(),time);
  const s=JSON.stringify(saved);
  const reviewed=evaluateSavedSignalSnapshot(saved,bars);
  assert.equal(JSON.stringify(bars),b);
  assert.equal(JSON.stringify(saved),s);
  assert.ok(!("winRate" in reviewed));
});
