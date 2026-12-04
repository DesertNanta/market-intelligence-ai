import test from "node:test";
import assert from "node:assert/strict";
import {HFM_V4_VERSION} from "../src/lib/hfm-v4-paper-signal.ts";
import {
  v4AlertStorageKey,v4AlertLastSeenKey,v4SignalAlertCandidate,
  v4ShouldNotify,v4LatestJournalSignal,
} from "../src/lib/hfm-v4-signal-alert.ts";

const NOW=new Date("2026-12-04T12:00:03.000Z");
const signal=()=>({
  version:HFM_V4_VERSION,
  symbol:"XAUUSDc",
  status:"PAPER_SIGNAL",
  side:"BUY",
  orderType:"MARKET_REFERENCE_ONLY",
  entry:3772.44,
  stopLoss:3762.44,
  takeProfit:3812.44,
  plannedRr:4,
  candleAt:"2026-12-04T11:55:00.000Z",
  quoteAt:"2026-12-04T12:00:02.000Z",
  generatedAt:"2026-12-04T12:00:03.000Z",
  quoteSpread:.34,
  reason:"Live verified",
  reasons:["Live verified"],
  newsRisk:"NOT_CHECKED",
  execution:"NONE",
});

test("fresh validated BUY paper quote is one alert candidate per strategy/candle/side",()=>{
  const one=v4SignalAlertCandidate(signal(),NOW);
  assert.ok(one);
  assert.equal(one.side,"BUY");
  assert.equal(one.entry,3772.44);
  assert.equal(one.id,HFM_V4_VERSION+"|2026-12-04T11:55:00.000Z|BUY");
  assert.equal(v4ShouldNotify(one,false,null),false,"notification must be opt-in");
  assert.equal(v4ShouldNotify(one,true,null),true);
  assert.equal(v4ShouldNotify(one,true,one.id),false,
    "duplicate candle/reload must never show the same alert twice");
  assert.equal(v4SignalAlertCandidate({...signal(),quoteAt:"2026-12-04T12:00:10.000Z"},NOW),null,
    "future data beyond clock tolerance must be rejected");
});

test("WAIT, stale quote, invalid price, wrong version and malformed direction never notify",()=>{
  const valid=signal();
  const cases=[
    {...valid,status:"WAIT",side:null},
    {...valid,status:"WAIT"},
    {...valid,version:"ANOTHER_STRATEGY"},
    {...valid,quoteAt:"2026-12-04T11:59:45.000Z"},
    {...valid,quoteAt:"2026-12-04T12:00:10.000Z"},
    {...valid,candleAt:"2026-12-04T11:40:00.000Z"},
    {...valid,entry:0},
    {...valid,entry:Number.NaN},
    {...valid,stopLoss:3782},
    {...valid,takeProfit:3765},
    {...valid,quoteAt:null},
  ];
  for(const item of cases){
    assert.equal(v4SignalAlertCandidate(item,NOW),null,JSON.stringify(item));
  }
  assert.equal(v4SignalAlertCandidate(valid,new Date("bad")),null);
});

test("SELL paper signals are accepted only with higher SL and lower TP",()=>{
  const sell={...signal(),side:"SELL",entry:3772.1,stopLoss:3780.1,takeProfit:3740.1};
  const result=v4SignalAlertCandidate(sell,NOW);
  assert.equal(result.side,"SELL");
  assert.equal(v4ShouldNotify(result,true,result.id),false);
  assert.equal(v4SignalAlertCandidate({...sell,takeProfit:3790},NOW),null);
});

test("alert keys isolate accounts and do not change paper journal storage",()=>{
  const a="123e4567-e89b-12d3-a456-426614174000";
  const b="123e4567-e89b-12d3-a456-426614174001";
  assert.notEqual(v4AlertStorageKey(a),v4AlertStorageKey(b));
  assert.ok(v4AlertLastSeenKey(a).startsWith(v4AlertStorageKey(a)));
  assert.throws(()=>v4AlertStorageKey(""),/tidak valid/);
});

test("last journal signal is chosen by capture timestamp not storage array order",()=>{
  assert.equal(v4LatestJournalSignal([]),null);
  const records=[
    {id:"newer",capturedAt:"2026-12-04T12:10:00.000Z",side:"BUY",entry:3772},
    {id:"older",capturedAt:"2026-12-04T11:50:00.000Z",side:"SELL",entry:3782},
  ];
  assert.equal(v4LatestJournalSignal(records).id,"newer");
  assert.equal(v4LatestJournalSignal(records.reverse()).id,"newer");
});
