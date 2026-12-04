import test from "node:test";
import assert from "node:assert/strict";
import {HFM_V4_VERSION} from "../src/lib/hfm-v4-paper-signal.ts";
import {
  V4_BACKGROUND_LOG_SCHEMA,V4_BACKGROUND_LOG_MAX,
  shouldLogV4BackgroundSignal,appendV4BackgroundLog,
  v4BackgroundLogDocument,parseV4BackgroundLog,
} from "../../../tools/desktop/background-journal-v4.mjs";

const candleAt="2026-12-04T12:55:00.000Z";
const quoteAt="2026-12-04T13:00:02.000Z";
const observedAt="2026-12-04T13:00:03.000Z";
const candidate=(side="BUY",candle=candleAt)=>({
  id:HFM_V4_VERSION+"|"+candle+"|"+side,
  side,entry:3772.44,
  stopLoss:side==="BUY"?3762.44:3782.44,
  takeProfit:side==="BUY"?3812.44:3732.44,
  quoteAt,candleAt:candle,
});

test("background monitor stores only valid new PAPER signal after opt-in, not baseline",()=>{
  const signal=candidate();
  assert.equal(shouldLogV4BackgroundSignal(signal,{
    enabled:true,lastSeenId:null,
    enabledAtMs:Date.parse("2026-12-04T12:54:00.000Z"),
  }),true);
  assert.equal(shouldLogV4BackgroundSignal(signal,{
    enabled:true,lastSeenId:null,
    enabledAtMs:Date.parse("2026-12-04T12:59:00.000Z"),
  }),false,"do not re-label an already formed candle as a new signal");
  assert.equal(shouldLogV4BackgroundSignal(signal,{
    enabled:false,lastSeenId:"previous",
    enabledAtMs:Date.parse("2026-12-04T12:54:00.000Z"),
  }),false);
  assert.equal(shouldLogV4BackgroundSignal(signal,{
    enabled:true,lastSeenId:signal.id,
    enabledAtMs:Date.parse("2026-12-04T12:54:00.000Z"),
  }),false);
});

test("valid BUY and SELL observations persist with source and no outcome or win rate",()=>{
  const one=appendV4BackgroundLog([],candidate(),observedAt);
  assert.equal(one.added,true);
  assert.equal(one.events.length,1);
  assert.equal(one.events[0].side,"BUY");
  assert.equal(one.events[0].source,"HFM_LIVE_PAPER_OBSERVATION");
  assert.equal("outcome" in one.events[0],false);
  assert.equal("pnlR" in one.events[0],false);
  assert.equal("accountId" in one.events[0],false);
  const same=appendV4BackgroundLog(one.events,candidate(),observedAt);
  assert.strictEqual(same.events,one.events,"duplicate must return original reference");
  assert.equal(same.added,false);
  const down=appendV4BackgroundLog(one.events,candidate("SELL"),observedAt);
  assert.equal(down.added,true);
  assert.equal(down.events[1].side,"SELL");
  assert.ok(down.events[1].stopLoss>down.events[1].entry);
  const stored=v4BackgroundLogDocument(down.events);
  assert.equal(JSON.parse(stored).schema,V4_BACKGROUND_LOG_SCHEMA);
  assert.deepEqual(parseV4BackgroundLog(stored),down.events);
});

test("invalid directions and timestamps fail closed and must not replace prior journal",()=>{
  const good=appendV4BackgroundLog([],candidate(),observedAt).events;
  const bads=[
    {...candidate(),entry:0},
    {...candidate(),stopLoss:3900},
    {...candidate(),takeProfit:3600},
    {...candidate(),id:"tampered"},
    {...candidate(),quoteAt:"garbage"},
  ];
  for(const bad of bads){
    const result=appendV4BackgroundLog(good,bad,observedAt);
    assert.equal(result.added,false);
    assert.strictEqual(result.events,good);
  }
  const stale=appendV4BackgroundLog(good,
    candidate("SELL"),"2026-12-04T13:00:30.000Z");
  assert.equal(stale.added,false,"observed 28 seconds after quote is not fresh");
  const future=appendV4BackgroundLog(good,
    candidate("SELL"),"2026-12-04T12:59:30.000Z");
  assert.equal(future.added,false);
});

test("import rejects malformed schema, duplicate IDs, and falsified outcomes",()=>{
  const entry=appendV4BackgroundLog([],candidate(),observedAt).events[0];
  const wrap=events=>JSON.stringify({
    schema:V4_BACKGROUND_LOG_SCHEMA,events,
  });
  assert.deepEqual(parseV4BackgroundLog("not json"),[]);
  assert.deepEqual(parseV4BackgroundLog(wrap([entry,entry])),[entry]);
  assert.deepEqual(parseV4BackgroundLog(wrap([{
    ...entry,source:"BROKER_FILLED_TRADE",
  }])),[]);
  assert.deepEqual(parseV4BackgroundLog(wrap([{
    ...entry,outcome:"WIN",pnlR:4,
  }])),[entry],"unsupported extra fields may not leak into journal");
  assert.deepEqual(parseV4BackgroundLog(wrap([{
    ...entry,id:"another-id",
  }])),[]);
  assert.deepEqual(parseV4BackgroundLog(JSON.stringify({
    schema:"UNKNOWN",events:[entry],
  })),[]);
});

test("bounded journal keeps last 500 unique paper signals and exports in stable order",()=>{
  let entries=[];
  const start=Date.parse("2026-12-04T13:00:00.000Z");
  for(let i=0;i<V4_BACKGROUND_LOG_MAX+8;i++){
    const c=new Date(start+i*300000).toISOString();
    const q=new Date(start+i*300000+1000).toISOString();
    const at=new Date(start+i*300000+2000).toISOString();
    const next=appendV4BackgroundLog(entries,{
      ...candidate(),id:HFM_V4_VERSION+"|"+c+"|BUY",
      candleAt:c,quoteAt:q,
    },at);
    assert.equal(next.added,true);
    entries=next.events;
  }
  assert.equal(entries.length,500);
  assert.ok(Date.parse(entries[0].observedAt)<Date.parse(entries.at(-1).observedAt));
  assert.deepEqual(parseV4BackgroundLog(v4BackgroundLogDocument(entries)),entries);
});
