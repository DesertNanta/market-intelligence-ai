import test from "node:test";
import assert from "node:assert/strict";
import {inspectMarketStructure} from "../src/lib/hfm-mt5-structure.ts";

const start=new Date("2026-12-03T12:00:00Z").getTime();
function createBar(i,overrides={}){
  return {time:new Date(start+i*900000).toISOString(),open:105,high:110,
    low:100,close:105,tickVolume:300,...overrides};
}
function base(n=40){return Array.from({length:n},(_,i)=>createBar(i));}

test("closed-candle BOS is only seen after confirmed swing break",()=>{
  const b=base();
  b[12]=createBar(12,{high:120});
  b[17]=createBar(17,{open:119,low:118,high:124,close:122});
  assert.equal(inspectMarketStructure(b.slice(0,14)).lastEvent,null);
  const r=inspectMarketStructure(b.slice(0,18));
  assert.equal(r.lastEvent?.kind,"BOS");
  assert.equal(r.lastEvent?.side,"BULLISH");
  assert.equal(r.lastEvent?.level,120);
  assert.equal(r.lastEvent?.at,b[17].time);
});
test("later reversal below independently confirmed low is CHoCH not repeated BOS",()=>{
  const b=base();
  b[12]=createBar(12,{high:120});
  b[17]=createBar(17,{open:119,low:118,high:124,close:122});
  b[20]=createBar(20,{low:95});
  b[25]=createBar(25,{open:96,low:90,high:100,close:93});
  const r=inspectMarketStructure(b.slice(0,26));
  assert.equal(r.lastEvent?.kind,"CHoCH");
  assert.equal(r.lastEvent?.side,"BEARISH");
  assert.equal(r.lastEvent?.level,95);
});
test("wick sweep of previous 10 closed bars needs close back inside",()=>{
  const b=base();
  b[39]=createBar(39,{open:105,low:96,close:106});
  const r=inspectMarketStructure(b);
  assert.equal(r.lastSweep?.side,"BULLISH");
  assert.equal(r.lastSweep?.level,100);
  assert.equal(r.lastSweep?.wick,96);
  assert.equal(r.lastSweep?.barsAgo,0);
  b[39]=createBar(39,{open:104,low:96,close:98});
  assert.equal(inspectMarketStructure(b).lastSweep,null);
});
test("only untouched three-candle FVGs count, fully closed bars only",()=>{
  const b=base();
  b[37]=createBar(37,{open:114,low:112,high:118,close:116});
  b[38]=createBar(38,{open:117,low:113,high:119,close:118});
  b[39]=createBar(39,{open:118,low:113,high:121,close:119});
  const r=inspectMarketStructure(b);
  assert.equal(r.nearestUntouchedFvg?.side,"BULLISH");
  assert.equal(r.nearestUntouchedFvg?.low,110);
  assert.equal(r.nearestUntouchedFvg?.high,112);
  b[39]=createBar(39,{open:113,low:111,high:121,close:119});
  assert.equal(inspectMarketStructure(b).nearestUntouchedFvg,null);
});
test("malformed or insufficient candles never create a false structure event",()=>{
  assert.equal(inspectMarketStructure(base(19)).lastEvent,null);
  const b=base();
  b[15]=createBar(15,{low:-1});
  assert.equal(inspectMarketStructure(b).lastEvent,null);
  assert.equal(inspectMarketStructure(base(),-1).lastEvent,null);
});
