import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {assessCloudAlertHealth} from "../src/lib/cloud-alert-health.ts";

const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const sql=read("../../../supabase/migrations/20261215132000_cloud_alert_owner_delivery_receipts.sql");
const route=read("../src/app/api/cloud/health/route.ts");
const panel=read("../src/components/cloud-alert-health-panel.tsx");
const page=read("../src/components/mobile-cloud-utilities-panels.tsx");
const now=new Date("2026-12-15T03:00:00Z");
const base={
 latestQuote:{observed_at:"2026-12-15T02:58:00Z",
   received_at:"2026-12-15T02:59:00Z",price_usd_oz:"3684.50"},
 previousQuote:{observed_at:"2026-12-15T02:57:00Z",
   received_at:"2026-12-15T02:58:00Z",price_usd_oz:"3683.50"},
 prefs:{enabled:true,momentum_enabled:false},
 momentum:{state:"WAIT",source_observed_at:"2026-12-15T02:58:00Z",
   change_pct:"0.05",sample_count:21,evaluated_at:"2026-12-15T02:59:00Z",
   explanation:"SMA not met."},
 watches:[{status:"ACTIVE"},{status:"TRIGGERED"}],
 receipts:[{source:"GOLD_LEVEL",state:"SENT",
   queued_at:"2026-12-15T02:55:00Z",sent_at:"2026-12-15T02:56:00Z",
   updated_at:"2026-12-15T02:56:00Z"}],
 news:[{status:"ARMED"}],
};
test("healthy spot and Telegram ACK have separate, accurate status",()=>{
  const h=assessCloudAlertHealth(base,now);
  assert.equal(h.spot.status,"FRESH");
  assert.equal(h.spot.ageMinutes,2);
  assert.equal(h.telegram.status,"ENABLED");
  assert.equal(h.telegram.recentSent,1);
  assert.equal(h.telegram.recentPending,0);
  assert.equal(h.telegram.recentFailed,0);
  assert.equal(h.priceWatches.active,1);
  assert.equal(h.priceWatches.triggered,1);
  assert.equal(h.momentum.status,"WAIT");
  assert.equal(h.news.armed,1);
});
test("missing quote, future quote and >6 minute data never show healthy",()=>{
  assert.equal(assessCloudAlertHealth({...base,latestQuote:null},now).spot.status,
    "UNAVAILABLE");
  assert.equal(assessCloudAlertHealth({...base,latestQuote:{
    ...base.latestQuote,observed_at:"2026-12-15T03:02:00Z"}},now).spot.status,
    "UNAVAILABLE");
  assert.equal(assessCloudAlertHealth({...base,
    latestQuote:{...base.latestQuote,observed_at:"2026-12-15T02:51:00Z"},
    previousQuote:{...base.previousQuote,observed_at:"2026-12-15T02:50:00Z"},
  },now).spot.status,"STALE");
  assert.equal(assessCloudAlertHealth({...base,
    latestQuote:{...base.latestQuote,observed_at:"2026-12-15T02:55:30Z"},
    previousQuote:{...base.previousQuote,observed_at:"2026-12-15T02:54:30Z"},
  },now).spot.status,"DELAYED");
});
test("stale momentum always WAIT even if last displayed state was WATCH_UP",()=>{
  const h=assessCloudAlertHealth({...base,momentum:{
    ...base.momentum,state:"WATCH_UP",source_observed_at:"2026-12-15T02:50:00Z",
  }},now);
  assert.equal(h.momentum.status,"WAIT");
  assert.equal(h.momentum.valid,false);
  assert.equal(h.momentum.changePct,null);
});
test("per-user RLS receipts mirror only status and do not copy private body or token",()=>{
  assert.match(sql,/cloud_alert_delivery_receipts enable row level security/);
  assert.match(sql,/grant select on public\.cloud_alert_delivery_receipts to authenticated/);
  assert.match(sql,/revoke all on public\.cloud_alert_delivery_receipts from public,anon,authenticated/);
  assert.match(sql,/\(select auth\.uid\(\)\)=user_id/);
  assert.match(sql,/TG_TABLE_NAME='cloud_telegram_alert_outbox'/);
  assert.match(sql,/TG_TABLE_NAME='cloud_gold_momentum_alert_outbox'/);
  assert.match(sql,/after insert or update of state,sent_at/);
  assert.doesNotMatch(sql,/vault|decrypted_secret|telegram_chat_id|new\.body/);
});
test("health API isolates account and fails closed; UI displays real delivery ACK",()=>{
  assert.match(route,/db\.auth\.getUser\(\)/);
  assert.match(route,/\.eq\("user_id",uid\)/);
  assert.match(route,/\.some\(Boolean\)/);
  assert.match(route,/CLOUD_HEALTH_UNAVAILABLE/);
  assert.match(route,/tradeReady:false,automaticOrders:false/);
  assert.match(panel,/SENT berarti Telegram API mengonfirmasi penerimaan/);
  assert.match(page,/CloudAlertHealthPanel/);
  assert.doesNotMatch(route,/service_role|orderSend|placeOrder/);
});
