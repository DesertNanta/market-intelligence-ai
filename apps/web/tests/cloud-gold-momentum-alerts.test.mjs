import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(relative)=>readFileSync(new URL(relative,import.meta.url),"utf8");
const sql=read("../../../supabase/migrations/20261215112000_cloud_gold_momentum_research_notifications.sql");
const route=read("../src/app/api/cloud/gold/momentum/route.ts");
const settings=read("../src/app/api/cloud/notifications/telegram/route.ts");
const form=read("../src/components/telegram-alert-settings-panel.tsx");
const dashboard=read("../src/components/mobile-cloud-utilities-panels.tsx");

test("momentum alerts must be disabled by default and owner preferences governed by existing RLS",()=>{
  assert.match(sql,/momentum_enabled boolean not null default false/);
  assert.match(sql,/grant update\(momentum_enabled\)/);
  assert.match(sql,/p\.enabled=true and p\.momentum_enabled=true/);
  assert.match(settings,/db\.auth\.getUser\(\)/);
  assert.match(settings,/sameOrigin\(request\)/);
  assert.match(settings,/user_id:context\.userId/);
  assert.match(form,/momentumEnabled,setMomentumEnabled/);
  assert.match(form,/Aktifkan notifikasi momentum Gold/);
});

test("only continuous, fresh 21 independent spot samples can create a research WATCH",()=>{
  assert.match(sql,/order by observed_at desc limit 21/);
  assert.match(sql,/last_at<now\(\)-interval '3 minutes'/);
  assert.match(sql,/interval '150 seconds'/);
  assert.match(sql,/move_pct>=0\.20/);
  assert.match(sql,/move_pct<=-0\.20/);
  assert.match(sql,/fast_avg>slow_avg\*1\.0005/);
  assert.match(sql,/fast_avg<slow_avg\*0\.9995/);
  assert.match(sql,/next_state<>'WAIT'/);
  assert.match(sql,/previous_state is distinct from next_state/);
  assert.doesNotMatch(sql,/orderSend|placeOrder|execution_price|INSERT INTO .*positions/i);
});

test("research alert outbox deduplicates, caps frequency and verifies Telegram response",()=>{
  assert.match(sql,/unique\(user_id,source_observed_at,label\)/);
  assert.match(sql,/interval '75 minutes'/);
  assert.match(sql,/\)<3/);
  assert.match(sql,/net\.http_post/);
  assert.match(sql,/vault\.decrypted_secrets/);
  assert.match(sql,/response_item\.status_code=200/);
  assert.match(sql,/response_item\.content::jsonb->>'ok'/);
  assert.match(sql,/o\.attempts<2/);
  assert.match(sql,/case when delivered then 'SENT'/);
  assert.match(sql,/private\.evaluate_cloud_gold_momentum\(\)/);
  assert.match(sql,/private\.deliver_cloud_gold_momentum_alerts\(\)/);
});

test("authenticated mobile research status always fails closed on stale data",()=>{
  assert.match(route,/db\.auth\.getUser\(\)/);
  assert.match(route,/now-sourceTime<=3\*60_000/);
  assert.match(route,/status:fresh\?data\.state:"WAIT"/);
  assert.match(route,/tradeReady:false,automaticOrders:false/);
  assert.match(route,/entry:null,stopLoss:null,takeProfit:null/);
  assert.match(dashboard,/CloudGoldMomentumPanel/);
  assert.match(form,/Bukan M15, bukan harga HFM, bukan instruksi BUY\/SELL/);
});
