import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const source=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const sql=source("../../../supabase/migrations/20261215094500_cloud_telegram_alerts.sql");
const api=source("../src/app/api/cloud/notifications/telegram/route.ts");
const ui=source("../src/components/telegram-alert-settings-panel.tsx");
const page=source("../src/components/mobile-cloud-utilities-panels.tsx");

test("Telegram preferences are owner scoped, disabled by default and have column-limited updates",()=>{
  assert.match(sql,/enable row level security/);
  assert.match(sql,/auth\.uid\(\)/);
  assert.match(sql,/default false/);
  assert.match(sql,/grant update\(telegram_chat_id,enabled\)/);
  assert.match(sql,/join public\.cloud_telegram_alert_prefs p/);
  assert.match(sql,/p\.enabled is true/);
  assert.doesNotMatch(sql,/grant (?:all|update) on public\.cloud_telegram_alert_prefs to (?:anon|authenticated)/i);
});
test("Telegram worker uses vaulted token, bounded attempts and response confirmation",()=>{
  assert.match(sql,/vault\.decrypted_secrets/);
  assert.match(sql,/market_telegram_bot_token/);
  assert.match(sql,/pg_try_advisory_xact_lock/);
  assert.match(sql,/on conflict \(watch_id\) do nothing/);
  assert.match(sql,/from net\._http_response/);
  assert.match(sql,/response_row\.status_code=200/);
  assert.match(sql,/o\.attempts<3/);
  assert.match(sql,/limit 4/);
  assert.match(sql,/market_gold_telegram_5min/);
  assert.match(sql,/Bukan BUY\/SELL broker/);
  assert.doesNotMatch(sql,/orderSend|placeOrder|market_order/);
});
test("Preferences API is authenticated, CSRF-protected and cannot alter someone else's user ID",()=>{
  assert.match(api,/db\.auth\.getUser\(\)/);
  assert.match(api,/sameOrigin\(request\)/);
  assert.match(api,/\.eq\("user_id",context\.userId\)/);
  assert.match(api,/user_id:context\.userId/);
  assert.match(api,/deliveryState:"NOT_VERIFIED"/);
  assert.doesNotMatch(api,/NEXT_PUBLIC_TELEGRAM|service_role|orderSend/);
});
test("Mobile page exposes Telegram settings but never promises a delivery",()=>{
  assert.match(page,/TelegramAlertSettingsPanel/);
  assert.match(ui,/Pengiriman Telegram belum diverifikasi/);
  assert.match(ui,/Tidak dapat membaca preferensi Telegram/);
  assert.doesNotMatch(ui,/telegram_bot_token|process\.env|orderSend/);
});
