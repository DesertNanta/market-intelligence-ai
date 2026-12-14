import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseGoldApiSpot,parseStoredCloudSpot,deriveCloudSpotTrend}
  from "../src/lib/cloud-gold-spot.ts";
const NOW=new Date("2026-12-14T16:05:00.000Z");
test("cloud XAU spot accepted with timestamp, never broker quote or entry",()=>{
  const q=parseGoldApiSpot({symbol:"XAU",currency:"USD",price:3840.25,
    updatedAt:"2026-12-14T16:04:00Z"},NOW);
  assert.equal(q?.freshness,"FRESH");
  assert.equal(q?.price,3840.25);
  assert.equal(q?.tradeReady,false);
  assert.equal(q?.brokerComparable,false);
});
test("unknown currency/provider schema and future timestamps fail closed",()=>{
  for(const item of [
    {symbol:"XAU",currency:"EUR",price:3840,updatedAt:"2026-12-14T16:04:00Z"},
    {symbol:"XAUUSDc",currency:"USD",price:3840,updatedAt:"2026-12-14T16:04:00Z"},
    {symbol:"XAU",currency:"USD",price:3840,updatedAt:"2026-12-14T16:08:00Z"},
    {symbol:"XAU",currency:"USD",price:null,updatedAt:"2026-12-14T16:04:00Z"},
  ])assert.equal(parseGoldApiSpot(item,NOW),null);
});
test("stale Saturday spot must remain marked STALE; never fill without data",()=>{
  const q=parseGoldApiSpot({symbol:"XAU",currency:"USD",price:3840,
    updatedAt:"2026-12-12T16:00:00Z"},NOW);
  assert.equal(q?.freshness,"STALE");
  assert.equal(parseStoredCloudSpot({provider:"gold-api.com",symbol:"XAU/USD",
    price_usd_oz:"bad",observed_at:"2026-12-14T16:00:00Z"},NOW),null);
});
test("only sufficient chronological snapshots return a non-broker trend",()=>{
  const rows=Array.from({length:13},(_,i)=>({
    provider:"gold-api.com",symbol:"XAU/USD",
    price_usd_oz:String(3800+i*.65),
    observed_at:new Date(+NOW-(12-i)*5*60000).toISOString(),
  }));
  const t=deriveCloudSpotTrend(rows,NOW);
  assert.equal(t.status,"REFERENCE_TREND");
  assert.equal(t.direction,"UP");
  assert.equal(t.brokerSignal,false);
  assert.equal(t.tradeReady,false);
  assert.equal(deriveCloudSpotTrend(rows.slice(0,5),NOW).status,"INSUFFICIENT");
  rows[8].observed_at=new Date(+NOW-20*60000).toISOString();
  rows[7].observed_at=new Date(+NOW-60*60000).toISOString();
  assert.equal(deriveCloudSpotTrend(rows,NOW).status,"INSUFFICIENT");
});
test("cloud API requires Supabase session and never supplies broker SL/TP",()=>{
  const s=readFileSync(new URL("../src/app/api/cloud/gold/route.ts",import.meta.url),"utf8");
  assert.match(s,/supabase\.auth\.getUser\(\)/);
  assert.match(s,/AUTH_REQUIRED/);
  assert.match(s,/executableSignal:"WAIT",entry:null,stopLoss:null,takeProfit:null/);
  assert.match(s,/next:\{revalidate:45\}/);
  assert.doesNotMatch(s,/service_role|orderSend|placeOrder|position_open/);
});
