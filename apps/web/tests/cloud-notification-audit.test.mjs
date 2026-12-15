import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const sql=read("../../../supabase/migrations/20261215133000_cloud_notification_history.sql");
const api=read("../src/app/api/cloud/notifications/history/route.ts");
const panel=read("../src/components/cloud-notification-audit-panel.tsx");
const page=read("../src/app/workspace/mobile/page.tsx");

test("one authenticated owner-scoped RPC reads only the requester's private alert history",()=>{
  assert.match(sql,/security definer/);
  assert.match(sql,/set search_path = ''/);
  assert.match(sql,/auth\.uid\(\) as uid/);
  assert.match(sql,/w\.user_id=r\.uid/);
  assert.match(sql,/o\.user_id=r\.uid/);
  assert.match(sql,/m\.user_id=r\.uid/);
  assert.match(sql,/p\.user_id=r\.uid/);
  assert.match(sql,/revoke all on function public\.cloud_notification_history\(integer\)/);
  assert.match(sql,/grant execute on function public\.cloud_notification_history\(integer\) to authenticated/);
  assert.doesNotMatch(sql,/p_user_id|p_chat_id|vault\.decrypted_secrets|bot_token/);
  assert.doesNotMatch(sql,/update public\.|delete from public\.|insert into public\./i);
});

test("audit excludes HTTP bodies, Chat IDs, vault tokens and raw errors from JSON payload",()=>{
  assert.match(sql,/TRIGGERED_NOT_QUEUED/);
  assert.match(sql,/from private\.cloud_telegram_alert_outbox/);
  assert.match(sql,/from private\.cloud_gold_momentum_alert_outbox/);
  assert.match(sql,/from public\.cloud_us_macro_reminders/);
  assert.match(sql,/from cron\.job_run_details/);
  assert.match(sql,/from public\.cloud_gold_spot_quotes/);
  assert.match(sql,/OWNER_ONLY_NO_SECRETS/);
  assert.match(sql,/limit least\(greatest\(coalesce\(p_limit,40\),1\),50\)/);
  assert.doesNotMatch(sql,/select \*|jsonb_agg\(o\)|to_jsonb\(o\)|\btelegram_chat_id\b|\bcontent\b|\blast_error\b/i);
});

test("API authenticates, calls one bounded read-only RPC and fails closed",()=>{
  assert.match(api,/db\.auth\.getUser\(\)/);
  assert.match(api,/db\.rpc\("cloud_notification_history",\{p_limit:40\}\)/);
  assert.match(api,/AUTH_REQUIRED/);
  assert.match(api,/AUDIT_UNAVAILABLE/);
  assert.match(api,/OWNER_ONLY_NO_SECRETS/);
  assert.match(api,/tradeReady:false,automaticOrders:false,brokerPrices:false/);
  assert.doesNotMatch(api,/service_role|NEXT_PUBLIC_TELEGRAM|orderSend|placeOrder/);
});

test("mobile audit labels API ACK accurately and offers real filters and refresh",()=>{
  assert.match(panel,/SENT berarti Telegram API merespons HTTP 200 dan ok=true/);
  assert.match(panel,/bukan bukti pesan telah dibaca/i);
  assert.match(panel,/TRIGGERED_NOT_QUEUED/);
  assert.match(panel,//api/cloud/notifications/history/);
  assert.match(panel,/aria-pressed=\{filter===key\}/);
  assert.match(panel,/onClick=\{\(\)=>void load\(\)\}/);
  assert.match(panel,/Alarm|Level Gold/);
  assert.match(panel,/Momentum Gold/);
  assert.match(panel,/News AS/);
  assert.match(panel,/timeZone:"Asia\/Makassar"/);
  assert.match(page,/CloudNotificationAuditPanel/);
  assert.doesNotMatch(panel,/process\.env|telegram_bot_token|orderSend/);
});
