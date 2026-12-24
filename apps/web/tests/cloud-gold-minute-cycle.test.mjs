import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {assessGoldWatch} from "../src/lib/cloud-gold-watch-diagnostics.ts";
import {parseGoldApiSpot,parseStoredCloudSpot} from "../src/lib/cloud-gold-spot.ts";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const minuteSql=read("../../../supabase/migrations/20261215104000_cloud_gold_alert_cycle_1min.sql");
const staleSql=read("../../../supabase/migrations/20261215104100_cloud_gold_watch_freshness_1min.sql");

test("minute worker runs ordered poll-evaluate-deliver in one transaction",()=>{
  const steps=[
    "perform private.poll_cloud_gold_spot();",
    "perform private.evaluate_cloud_gold_watches();",
    "perform private.deliver_cloud_gold_watch_telegram();",
  ];
  const indexes=steps.map(x=>minuteSql.indexOf(x));
  assert.ok(indexes.every(i=>i>=0));
  assert.ok(indexes[0]<indexes[1]&&indexes[1]<indexes[2]);
  assert.match(minuteSql,/market_gold_alert_cycle_1min/);
  assert.match(minuteSql,/'\* \* \* \* \*'/);
  for(const name of ["market_gold_spot_5min","market_gold_watches_5min","market_gold_telegram_5min"])
    assert.ok(minuteSql.includes(name));
  assert.match(minuteSql,/cron\.unschedule\(job_name\)/);
  assert.doesNotMatch(minuteSql,/orderSend|placeOrder|NEXT_PUBLIC_TELEGRAM/);
});
test("minute evaluator rejects stale sources and never retro-triggers older observations",()=>{
  assert.match(staleSql,/newest\.observed_at < now\(\)-interval '4 minutes'/);
  assert.match(staleSql,/previous\.observed_at < now\(\)-interval '7 minutes'/);
  assert.match(staleSql,/newest\.observed_at >= created_at/);
  assert.match(staleSql,/previous\.price_usd_oz < target_price/);
  assert.match(staleSql,/newest\.price_usd_oz >= target_price/);
});
test("mobile diagnostics and source parser reject >4-minute quotes",()=>{
  const now=new Date("2026-12-15T03:01:00Z");
  const fresh={symbol:"XAU",currency:"USD",price:3670,updatedAt:"2026-12-15T03:00:00Z"};
  const stale={...fresh,updatedAt:"2026-12-15T02:56:00Z"};
  assert.equal(parseGoldApiSpot(fresh,now)?.freshness,"FRESH");
  assert.equal(parseGoldApiSpot(stale,now)?.freshness,"STALE");
  const stored={provider:"gold-api.com",symbol:"XAU/USD",price_usd_oz:3670,observed_at:"2026-12-15T02:56:00Z"};
  assert.equal(parseStoredCloudSpot(stored,now)?.freshness,"STALE");
  const watch={direction:"ABOVE",target_price:3672,status:"ACTIVE",created_at:"2026-12-15T02:54:00Z"};
  assert.equal(assessGoldWatch(watch,
    {price_usd_oz:3673,observed_at:"2026-12-15T02:56:00Z"},
    {price_usd_oz:3671,observed_at:"2026-12-15T02:55:00Z"},now).state,"WAIT_SOURCE");
});
test("mobile labels do not promise HFM live ticks or perfect notification delivery",()=>{
  const ui=read("../src/components/cloud-gold-watches-panel.tsx");
  assert.match(ui,/sekitar setiap menit/);
  assert.match(ui,/bukan push notification/);
  assert.match(ui,/Gold API \(bukan HFM\)/);
  assert.doesNotMatch(ui,/orderSend|placeOrder/);
});
