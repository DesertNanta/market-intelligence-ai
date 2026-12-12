import test from "node:test";
import assert from "node:assert/strict";
import { summarizeIdxScreenRejections } from "../src/lib/idx-discovery-diagnostics.ts";

test("aggregates per-stock technical failures without double-counting duplicate vetoes",()=>{
  const reasons=summarizeIdxScreenRejections([
    {symbol:"BBCA",eligibleBuy:false,eligibilityReasons:["RSI14 di luar rentang","RVOL20 rendah","RVOL20 rendah"]},
    {symbol:"BBRI",eligibleBuy:false,eligibilityReasons:["RSI14 di luar rentang","Stop tidak valid"]},
    {symbol:"TLKM",eligibleBuy:true,eligibilityReasons:[]},
  ]);
  assert.deepEqual(reasons,[
    {reason:"RSI14 di luar rentang",stocks:2},
    {reason:"RVOL20 rendah",stocks:1},
    {reason:"Stop tidak valid",stocks:1},
  ]);
});

test("empty or valid universe gives no invented reasons or data",()=>{
  assert.deepEqual(summarizeIdxScreenRejections([]),[]);
  assert.deepEqual(summarizeIdxScreenRejections([
    {symbol:"BBCA",eligibleBuy:true,eligibilityReasons:[]},
  ]),[]);
  assert.deepEqual(summarizeIdxScreenRejections([
    {symbol:"BBRI",eligibleBuy:false,eligibilityReasons:[""," "]},
  ]),[]);
});

test("repeated ticker IDs do not inflate the number of rejected stocks",()=>{
  const result=summarizeIdxScreenRejections([
    {symbol:"BBRI",eligibleBuy:false,eligibilityReasons:["Tidak ada setup BUY"]},
    {symbol:"BBRI",eligibleBuy:false,eligibilityReasons:["Tidak ada setup BUY"]},
  ]);
  assert.deepEqual(result,[{reason:"Tidak ada setup BUY",stocks:1}]);
});
