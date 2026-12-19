import test from "node:test";
import assert from "node:assert/strict";
import {inspectHfmMt5Snapshot} from "../src/lib/hfm-mt5-bridge.ts";
import {scanHfmIntradayOpportunity} from "../src/lib/hfm-intraday-opportunity.ts";

const NOW = new Date("2026-12-08T07:01:00.000Z");
const TF = {M5:300,M15:900,H1:3600,H4:14400};
const quoteAt = (when) => new Date(when.getTime() - 500).toISOString();

function candles(tf, side = "BUY", count = 220) {
  const seconds = TF[tf];
  const lastEnd = Math.floor(NOW.getTime() / (seconds * 1000)) * seconds * 1000;
  return Array.from({length:count}, (_,i) => {
    const t = new Date(lastEnd - (count-i)*seconds*1000).toISOString();
    const slope = side === "BUY" ? 1 : -1;
    const close = 3760 + slope * (i * .085 + .3 * Math.sin(i*1.8));
    const open = close - slope * .08;
    const high = Math.max(open,close)+.38;
    const low = Math.min(open,close)-.38;
    return {time:t,open,high,low,close,tickVolume:190+i};
  });
}
function makeFixture(side = "BUY") {
  const timeframes = Object.fromEntries(Object.entries(TF).map(([tf,intervalSeconds])=>{
    const rows = candles(tf,side);
    if (tf === "M5") {
      const last = rows.at(-1), prev = rows.at(-2);
      last.close = prev.close + (side === "BUY" ? 1.2 : -1.2);
      last.open = prev.close + (side === "BUY" ? .16 : -.16);
      last.high = Math.max(last.open,last.close)+.25;
      last.low = Math.min(last.open,last.close)-.25;
    }
    const last = rows.at(-1);
    return [tf,{
      intervalSeconds,volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
      lastCompletedAt:last.time,
      lastCompletedAgeSeconds:
        (NOW.getTime()-Date.parse(last.time)-intervalSeconds*1000)/1000,
      bars:rows,
    }];
  }));
  const lastPrice = timeframes.M5.bars.at(-1).close;
  const bid = Number((lastPrice - (side === "BUY" ? .14 : .06)).toFixed(4));
  const ask = Number((bid + .18).toFixed(4));
  return {
    version:"HFM_MT5_BRIDGE_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",
    brokerVerified:true,status:"LIVE",generatedAt:NOW.toISOString(),
    quote:{bid,ask,spread:.18,tickAt:quoteAt(NOW),tickAgeSeconds:.5},
    specification:{digits:2,point:.01,tickSize:.01,stopsLevelPoints:100,
      minimumStopDistancePrice:1,contractSizePerLot:1,
      volumeMin:.01,volumeStep:.01},
    timeframes,warnings:[],
  };
}
function shiftedQuote(source, next) {
  return {...source,
    generatedAt:next.toISOString(),
    quote:{...source.quote,tickAt:quoteAt(next),tickAgeSeconds:.5},
    timeframes:Object.fromEntries(Object.entries(source.timeframes).map(([tf,t])=>
      [tf,{...t,lastCompletedAgeSeconds:
        (next.getTime()-Date.parse(t.lastCompletedAt)-t.intervalSeconds*1000)/1000}])),
  };
}

test("fresh HFM validated M5 continuation can yield near-quote BUY candidate without order",()=>{
  const payload = makeFixture("BUY");
  const source = inspectHfmMt5Snapshot(payload,NOW);
  assert.equal(source.dataReady,true,JSON.stringify(source.blockers));
  const scan = scanHfmIntradayOpportunity(payload,NOW);
  assert.equal(scan.status,"CANDIDATE",scan.reason);
  assert.equal(scan.candidate.side,"BUY");
  assert.ok(["M5_PULLBACK","M5_BREAKOUT","M5_CONTINUATION"].includes(scan.candidate.pattern));
  assert.ok(Math.abs(scan.candidate.indicativeEntry - payload.quote.ask) <= .01);
  assert.ok(scan.candidate.stopLoss < scan.candidate.indicativeEntry);
  assert.ok(scan.candidate.takeProfit > scan.candidate.indicativeEntry);
  assert.ok(scan.candidate.riskRewardGross >= 1.59);
  assert.ok(!("orderType" in scan.candidate));
  assert.match(scan.strategyStatus,/EXPERIMENTAL/);
  assert.equal(scan.candidate.confirmedM5AtUTC,
    new Date(Date.parse(payload.timeframes.M5.lastCompletedAt)+300000).toISOString());
});
test("fresh HFM bearish M15 and H1 can yield indicative SELL setup with bid entry",()=>{
  const payload = makeFixture("SELL");
  const source = inspectHfmMt5Snapshot(payload,NOW);
  assert.equal(source.dataReady,true,JSON.stringify(source.blockers));
  const scan = scanHfmIntradayOpportunity(payload,NOW);
  assert.equal(scan.status,"CANDIDATE",scan.reason);
  assert.equal(scan.candidate.side,"SELL");
  assert.ok(Math.abs(scan.candidate.indicativeEntry - payload.quote.bid) <= .01);
  assert.ok(scan.candidate.stopLoss > scan.candidate.indicativeEntry);
  assert.ok(scan.candidate.takeProfit < scan.candidate.indicativeEntry);
});

test("live server status cannot override stale quote or mismatched HFM broker",()=>{
  const raw = makeFixture();
  const cases = [
    {...raw, brokerVerified:false},
    {...raw,status:"STALE"},
    {...raw,quote:{...raw.quote,tickAt:new Date(NOW.getTime()-30000).toISOString(),
      tickAgeSeconds:30}},
    {...raw,broker:"FAKE"},
    {...raw,mode:"ORDER_EXECUTION"},
  ];
  for (const item of cases) {
    const scan = scanHfmIntradayOpportunity(item,NOW);
    assert.equal(scan.status,"WAIT");
    assert.equal(scan.candidate,null);
  }
});
test("scanner expires on old M5 close despite refreshed live quote; no historical backfill",()=>{
  const first = makeFixture();
  const later = new Date(NOW.getTime()+65000); // 125 seconds after M5 close
  const raw = shiftedQuote(first,later);
  assert.equal(inspectHfmMt5Snapshot(raw,later).dataReady,true);
  assert.equal(scanHfmIntradayOpportunity(raw,later).status,"WAIT");
});

test("wide spread blocks candidate rather than forcing 10 daily entries",()=>{
  const raw = makeFixture();
  const altered = {...raw,quote:{...raw.quote,ask:raw.quote.bid + 8,spread:8}};
  assert.equal(inspectHfmMt5Snapshot(altered,NOW).dataReady,true);
  const scan = scanHfmIntradayOpportunity(altered,NOW);
  assert.equal(scan.status,"WAIT");
  assert.match(scan.reason,/Spread/);
});
test("no complete M5 history is WAIT, and scanner is pure/deterministic",()=>{
  const raw = makeFixture();
  const serialized = JSON.stringify(raw);
  const result = scanHfmIntradayOpportunity(raw,NOW);
  assert.deepEqual(scanHfmIntradayOpportunity(raw,NOW),result);
  assert.equal(JSON.stringify(raw),serialized);
  const shortened={...raw,timeframes:{
    ...raw.timeframes,M5:{...raw.timeframes.M5,bars:raw.timeframes.M5.bars.slice(-12)},
  }};
  assert.equal(scanHfmIntradayOpportunity(shortened,NOW).candidate,null);
});
