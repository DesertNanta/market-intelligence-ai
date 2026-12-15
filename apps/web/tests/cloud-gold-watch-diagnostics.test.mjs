import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const src=read("../src/lib/cloud-gold-watch-diagnostics.ts");
const js=ts.transpileModule(src,{compilerOptions:{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
}}).outputText;
const compiled={exports:{}};
new Function("module","exports",js)(compiled,compiled.exports);
const {assessGoldWatch}=compiled.exports;

const now=new Date("2026-12-15T02:25:00.000Z");
const watch={status:"ACTIVE",direction:"ABOVE",target_price:"3672",
  created_at:"2026-12-15T02:18:57.000Z"};
const previous={price_usd_oz:"3675",observed_at:"2026-12-15T02:19:32.000Z"};
const latest={price_usd_oz:"3677",observed_at:"2026-12-15T02:24:32.000Z"};

test("watch created after last cloud sample must wait for a new observation",()=>{
  const prev={price_usd_oz:"3677",observed_at:"2026-12-15T02:09:32.000Z"};
  const old={price_usd_oz:"3677",observed_at:"2026-12-15T02:14:32.000Z"};
  const d=assessGoldWatch(watch,old,prev,new Date("2026-12-15T02:20:00.000Z"));
  assert.equal(d.state,"WAIT_NEW_SAMPLE");
});
test("already above an ABOVE threshold is not a new upward crossing",()=>{
  const d=assessGoldWatch(watch,latest,previous,now);
  assert.equal(d.state,"ALREADY_BEYOND");
  assert.match(d.explanation,/turun di bawahnya/);
});
test("only actual sampled crossing can become pending",()=>{
  const below={...previous,price_usd_oz:"3671"};
  assert.equal(assessGoldWatch(watch,latest,below,now).state,"CROSS_PENDING");
  assert.equal(assessGoldWatch({...watch,direction:"BELOW",target_price:"3671"},
    {...latest,price_usd_oz:"3670"},previous,now).state,"CROSS_PENDING");
});
test("stale, missing or duplicate source never appears live",()=>{
  assert.equal(assessGoldWatch(watch,null,previous,now).state,"WAIT_SOURCE");
  assert.equal(assessGoldWatch(watch,latest,previous,new Date("2026-12-15T03:30:00.000Z")).state,"WAIT_SOURCE");
  assert.equal(assessGoldWatch(watch,latest,latest,now).state,"WAIT_SOURCE");
});
test("authenticated API includes read-only source provenance and user-specific diagnostics",()=>{
  const api=read("../src/app/api/cloud/gold/watch/route.ts");
  const panel=read("../src/components/cloud-gold-watches-panel.tsx");
  const sql=read("../../../supabase/migrations/20261215023000_gold_watch_creation_boundary.sql");
  assert.match(api,/db\.auth\.getUser\(\)/);
  assert.match(api,/assessGoldWatch/);
  assert.match(api,/\.eq\("user_id",ctx\.userId\)/);
  assert.match(panel,/Sampel terakhir yang dipantau server/);
  assert.match(panel,/monitorError/);
  assert.match(sql,/newest\.observed_at >= created_at/);
  assert.doesNotMatch(sql,/orderSend|placeOrder/);
});
