import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/news-scenario.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
const moduleRef = {exports: {}};
new Function("module", "exports", js)(moduleRef, moduleRef.exports);
const {analyzeCoreCpi, analyzeInflationRelease} = moduleRef.exports;

test("before publication stays WAIT, never invents an 81% probability", () => {
  const r = analyzeCoreCpi({ previous: 0.3, forecast: 0.2, actual: null, ppiPrevious: 1.4, ppiLatest: 0.3 });
  assert.equal(r.phase, "PRE_RELEASE"); assert.equal(r.bias, "DOVISH"); assert.equal(r.decision, "WAIT");
});
test("equal release forecast means WAIT", () => {
  assert.equal(analyzeCoreCpi({previous: 0.3, forecast: 0.2, actual: 0.2, priceConfirmed:true,spreadChecked:true,releaseWindowPassed:true,actualSourceConfirmed:true}).decision, "WAIT");
});
test("surprises require both post-release confirmations", () => {
  const x = {previous:0.3,forecast:0.2,actual:0.1};
  assert.equal(analyzeCoreCpi(x).decision, "WAIT");
  assert.equal(analyzeCoreCpi({...x,priceConfirmed:true,spreadChecked:true,releaseWindowPassed:true,actualSourceConfirmed:true}).decision, "BUY_CANDIDATE");
  assert.equal(analyzeCoreCpi({...x,actual:0.4,priceConfirmed:true,spreadChecked:true,releaseWindowPassed:true,actualSourceConfirmed:true}).decision, "SELL_CANDIDATE");
});
test("invalid values fail closed", () => {
  assert.equal(analyzeCoreCpi({previous:null,forecast:0.2,actual:null}).decision,"WAIT");
  assert.equal(analyzeCoreCpi({previous:0.3,forecast:0.2,actual:NaN}).decision,"WAIT");
});

test("PPI scheduled scenario stays WAIT before actual", () => {
 const r = analyzeInflationRelease({previous:0.3,forecast:0.2,actual:null,ppiPrevious:0.4,ppiLatest:0.2}, "PPI");
 assert.equal(r.phase,"PRE_RELEASE"); assert.equal(r.decision,"WAIT"); assert.ok(r.reasons.some(x=>x.includes("PPI")));
});
test("PPI actual surprise has conditional direction, not auto-order", () => {
 const x={previous:0.3,forecast:0.2,actual:0.1,priceConfirmed:true,spreadChecked:true,releaseWindowPassed:true,actualSourceConfirmed:true};
 assert.equal(analyzeInflationRelease(x,"PPI").decision,"BUY_CANDIDATE");
 assert.equal(analyzeInflationRelease({...x,actual:0.4},"PPI").decision,"SELL_CANDIDATE");
 assert.equal(analyzeInflationRelease({...x,actual:null},"PPI").decision,"WAIT");
});

test("PPI before confirmed release must stay WAIT even if user claims price and spread confirmation",()=>{
 const x={previous:0.3,forecast:0.2,actual:0.1,priceConfirmed:true,spreadChecked:true};
 assert.equal(analyzeInflationRelease(x,"PPI").decision,"WAIT");
 assert.equal(analyzeInflationRelease({...x,releaseWindowPassed:true},"PPI").decision,"WAIT");
 assert.equal(analyzeInflationRelease({...x,actualSourceConfirmed:true},"PPI").decision,"WAIT");
});
