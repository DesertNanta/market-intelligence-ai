import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const source=readFileSync(new URL("../src/lib/twelve-gold-research.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const local={exports:{}};
new Function("module","exports",js)(local,local.exports);
const {parseTwelveGoldM15,analyzeTwelveGoldM15}=local.exports;

const now=new Date("2026-12-15T10:15:00Z");
function payload(slope=0.5){
 const last=Date.parse("2026-12-15T09:45:00Z");
 const values=Array.from({length:60},(_,i)=>{
   const close=3000+(59-i)*slope;
   const at=new Date(last-i*900000).toISOString().replace("T"," ").replace(".000Z","");
   return {datetime:at,open:String(close-0.3),high:String(close+1),
      low:String(close-1),close:String(close)};
 });
 return {meta:{symbol:"XAU/USD",interval:"15min"},values};
}
test("validated 15-minute provider bars support a watch-only up/down classification",()=>{
 const bullish=analyzeTwelveGoldM15(parseTwelveGoldM15(payload(),now),now);
 const bearish=analyzeTwelveGoldM15(parseTwelveGoldM15(payload(-0.5),now),now);
 assert.equal(bullish.state,"WATCH_UP");
 assert.equal(bearish.state,"WATCH_DOWN");
 for(const r of [bullish,bearish]){
   assert.equal(r.tradeReady,false);assert.equal(r.automaticOrders,false);
   assert.equal(r.provider,"TWELVE_DATA");
   assert.notEqual(r.instrument,"HFM XAUUSDc");
 }
});
test("provider errors, non-gold symbol, gaps and stale bars fail closed",()=>{
 assert.throws(()=>parseTwelveGoldM15({status:"error",code:429},now),/Akses/);
 assert.throws(()=>parseTwelveGoldM15({...payload(),meta:{symbol:"EUR/USD",interval:"15min"}},now),/Simbol/);
 const gap=payload();gap.values[1].datetime=gap.values[0].datetime;
 assert.throws(()=>parseTwelveGoldM15(gap,now),/duplikat/);
 assert.throws(()=>parseTwelveGoldM15(payload(),new Date("2026-12-16T10:15:00Z")) ,/kedaluwarsa/);
});
test("independent data cannot expose HFM execution prices or automatic orders",()=>{
 assert.doesNotMatch(source,/orderSend|placeOrder|NEXT_PUBLIC_TWELVE|fetch\(/);
 assert.match(source,/tradeReady:false/);
});
