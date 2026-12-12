import test from "node:test";
import assert from "node:assert/strict";
import { summarizeIdxScreenRejections,selectIdxTechnicalWatch } from "../src/lib/idx-discovery-diagnostics.ts";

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


const rvolVeto="RVOL20 di bawah 0,70× atau tidak tersedia.";
function watched(symbol,rvol=0.65){
  return {
    symbol,name:"Issuer "+symbol,eligibleBuy:false,
    fundamentals:null,eligibilityReasons:[rvolVeto],
    estimated20DayTurnoverIdr:2_000_000_000,
    summary:{
      decision:"BUY",recentQuality:"NO_FLAGS",staleByCalendarDays:false,
      close:7500,entry:7600,stopLoss:7300,takeProfit1:8100,
      relativeVolume20:rvol,rsi14:58,lastTradingDate:"2026-12-11",
    },
  };
}

test("watch-only ranking prioritizes valid RVOL closest to threshold, no fabricated BUY",()=>{
  const base=[watched("UNTR",0.3),watched("ICBP",0.6),watched("BBCA",0.69)];
  const frozen=JSON.stringify(base);
  const result=selectIdxTechnicalWatch(base,2);
  assert.deepEqual(result.map(x=>x.symbol),["BBCA","ICBP"]);
  assert.ok(result.every(x=>x.eligibleBuy===false && x.fundamentals===null));
  assert.equal(JSON.stringify(base),frozen);
  assert.deepEqual(selectIdxTechnicalWatch(base,5).map(x=>x.symbol),
    ["BBCA","ICBP","UNTR"]);
});

test("watch-only list excludes WAIT without a BUY plan, stale data, low liquidity and multi-veto issuers",()=>{
  const invalid=[
    {...watched("TLKM"),eligibilityReasons:[rvolVeto,"Tidak ada setup BUY"]},
    {...watched("ANTM"),summary:{...watched("ANTM").summary,decision:"WAIT"}},
    {...watched("AMRT"),summary:{...watched("AMRT").summary,staleByCalendarDays:true}},
    {...watched("BBRI"),estimated20DayTurnoverIdr:1e8},
    {...watched("INDF"),summary:{...watched("INDF").summary,stopLoss:7800}},
    {...watched("ASII"),fundamentals:{status:"FAIL"}},
    {...watched("KLBF"),eligibleBuy:true},
  ];
  assert.deepEqual(selectIdxTechnicalWatch(invalid),[]);
  assert.equal(selectIdxTechnicalWatch([watched("BBCA",null)]).length,1);
  assert.throws(()=>selectIdxTechnicalWatch([],6),/Batas/);
});
