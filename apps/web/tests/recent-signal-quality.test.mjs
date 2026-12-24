import test from "node:test";
import assert from "node:assert/strict";
import { inspectCandleQuality } from "../src/lib/eod-chart-quality.ts";
import { inspectRecentSignalQuality } from "../src/lib/recent-signal-quality.ts";

function sample(count = 90) {
  return Array.from({length:count},(_,i)=>{
    const epoch=Date.UTC(2026,7,5+i);
    const close=100+i*.05;
    return {time:new Date(epoch).toISOString(),epoch,open:close,
      high:close+2,low:close-2,close,volume:1000+i};
  });
}
function spike(rows, i) {
  const copy=rows.map(x=>({...x}));
  copy[i]={...copy[i],open:300,high:301,low:299,close:300};
  return copy;
}

test("old corporate-action-like outliers remain in historical report but do not veto recent clean setup",()=>{
  const rows=spike(sample(),12);
  const historical=inspectCandleQuality(rows);
  const scoped=inspectRecentSignalQuality(rows,historical);
  assert.equal(historical.status,"REVIEW");
  assert.ok(historical.totalFlags>0);
  assert.equal(scoped.recent.status,"NO_FLAGS");
  assert.equal(scoped.recent.totalFlags,0);
  assert.ok(scoped.historicalFlagsOutsideWindow>0);
  assert.equal(scoped.reviewedSessions,30);
  assert.equal(scoped.endDate,rows.at(-1).time.slice(0,10));
  assert.equal(scoped.startDate,rows.at(-30).time.slice(0,10));
});

test("recent anomalies still veto a setup and preserve exact observation dates",()=>{
  const rows=spike(sample(),85);
  const scoped=inspectRecentSignalQuality(rows);
  assert.equal(scoped.recent.status,"REVIEW");
  assert.ok(scoped.recent.totalFlags>0);
  assert.ok(scoped.recent.flags.some(f=>f.date===rows[85].time.slice(0,10)));
});

test("30th most recent candle compares against 31st prior bar without lookahead",()=>{
  const rows=spike(sample(),60);
  const scoped=inspectRecentSignalQuality(rows);
  assert.equal(scoped.startDate,rows[60].time.slice(0,10));
  assert.ok(scoped.recent.totalFlags>=1);
  assert.ok(scoped.recent.flags.some(f=>f.date===rows[60].time.slice(0,10)));
});

test("an isolated old flat-zero-volume flag on predecessor is excluded from new 30-session gate",()=>{
  const rows=sample();
  const i=59;
  rows[i]={...rows[i],open:103,high:103,low:103,close:103,volume:0};
  const scoped=inspectRecentSignalQuality(rows);
  assert.ok(inspectCandleQuality(rows).totalFlags>0);
  assert.equal(scoped.recent.status,"NO_FLAGS");
  assert.ok(scoped.historicalFlagsOutsideWindow>0);
});

test("short and empty history produce honest metadata; original candles unchanged",()=>{
  assert.equal(inspectRecentSignalQuality([]).reviewedSessions,0);
  const rows=sample(15);
  const snapshot=JSON.stringify(rows);
  const scoped=inspectRecentSignalQuality(rows);
  assert.equal(scoped.reviewedSessions,15);
  assert.equal(scoped.historicalFlagsOutsideWindow,0);
  assert.equal(JSON.stringify(rows),snapshot);
});
