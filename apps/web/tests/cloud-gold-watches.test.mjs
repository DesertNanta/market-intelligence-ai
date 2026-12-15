import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const s=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("cloud watch levels have owner RLS and immutable triggered status from client",()=>{
 const sql=s("../../../supabase/migrations/20261214154500_cloud_gold_price_watches.sql");
 assert.match(sql,/enable row level security/);
 assert.match(sql,/auth\.uid\(\)/);
 assert.match(sql,/grant update\(status\)/);
 assert.match(sql,/with check \(\(select auth\.uid\(\)\)=user_id and status='CANCELLED'/);
 assert.match(sql,/previous\.price_usd_oz < target_price/);
 assert.match(sql,/newest\.price_usd_oz >= target_price/);
 assert.match(sql,/previous\.price_usd_oz > target_price/);
 assert.match(sql,/newest\.price_usd_oz <= target_price/);
 assert.match(sql,/market_gold_watches_5min/);
});
test("cloud watch API validates authenticated user, CSRF origin, input and limit",()=>{
 const route=s("../src/app/api/cloud/gold/watch/route.ts");
 assert.match(route,/db\.auth\.getUser\(\)/);
 assert.match(route,/sameOrigin\(request\)/);
 assert.match(route,/LIMIT_10_ACTIVE/);
 assert.match(route,/\.eq\("user_id",ctx\.userId\)/);
 assert.match(route,/status:"CANCELLED"/);
 assert.doesNotMatch(route,/service_role|orderSend|placeOrder/);
});
test("mobile app renders asynchronous price watch status but no order placement",()=>{
 const src=s("../src/components/cloud-gold-watches-panel.tsx");
 const page=s("../src/components/mobile-cloud-utilities-panels.tsx");
 assert.match(page,/CloudGoldWatchesPanel/);
 assert.match(src,/Tidak dapat membatalkan level/);
 assert.match(src,/bukan push notification/);
 assert.doesNotMatch(src,/orderSend|placeOrder|position_open/);
});
