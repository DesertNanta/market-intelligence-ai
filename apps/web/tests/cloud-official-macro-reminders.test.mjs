import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const sql=src("../../../supabase/migrations/20261215124000_official_macro_reminder_telegram.sql");
const api=src("../src/app/api/cloud/news/reminders/route.ts");
const panel=src("../src/components/official-macro-reminder-panel.tsx");
const macro=src("../src/components/us-macro-news-panel.tsx");

test("official reminder endpoint authenticates owner and revalidates exact timed source server-side",()=>{
  assert.match(api,/db\.auth\.getUser\(\)/);
  assert.match(api,/sameOrigin\(request\)/);
  assert.match(api,/fetchOfficialUsCalendar\(now\)/);
  assert.match(api,/\["AVAILABLE","PARTIAL"\]\.includes\(official\.status\)/);
  assert.match(api,/official\.events\.find\(e=>e\.id===eventId\)/);
  assert.match(api,/event\.allDayEastern/);
  assert.match(api,/time<now\.getTime\(\)\+32\*60_000/);
  assert.match(api,/event\.estimate!==null/);
  assert.match(api,/TELEGRAM_NOT_ENABLED/);
  assert.match(api,/LIMIT_10_REMINDERS/);
  assert.match(api,/\.eq\("user_id",ctx\.userId\)/);
  assert.doesNotMatch(api,/orderSend|placeOrder|service_role|NEXT_PUBLIC_TELEGRAM/);
});
test("opt-in RLS guards each owner's schedule and user can cancel only ARMED",()=>{
  assert.match(sql,/cloud_us_macro_reminders enable row level security/);
  assert.match(sql,/\(select auth\.uid\(\)\)=user_id/);
  assert.match(sql,/grant update\(status\)/);
  assert.match(sql,/using\(\(select auth\.uid\(\)\)=user_id and status='ARMED'\)/);
  assert.match(sql,/with check\(\(select auth\.uid\(\)\)=user_id and status='CANCELLED'\)/);
  assert.match(sql,/unique\(user_id,event_id\)/);
  assert.match(sql,/kind in \('CPI','PPI','NFP','PCE','GDP','RETAIL_SALES'\)/);
  assert.doesNotMatch(sql,/INSERT INTO .*positions|orderSend|placeOrder/i);
});
test("Telegram macro alert is bounded, sent only before release with ACK and separate cron",()=>{
  assert.match(sql,/event_at<=now\(\)\+interval '30 minutes'/);
  assert.match(sql,/event_at>now\(\)\+interval '10 minutes'/);
  assert.match(sql,/p\.enabled=true/);
  assert.match(sql,/market_official_macro_reminders_1min/);
  assert.match(sql,/private\.deliver_official_macro_reminders/);
  assert.match(sql,/response_item\.status_code=200/);
  assert.match(sql,/response_item\.content::jsonb->>'ok'/);
  assert.match(sql,/vault\.decrypted_secrets/);
  assert.match(sql,/token !~ /);
  assert.match(sql,/forecast/i);
  assert.match(sql,/Bukan sinyal BUY\/SELL/);
});
test("news UI offers opt-in only for official timed future events, never FOMC date-only",()=>{
  assert.match(panel,/!e\.allDayEastern/);
  assert.match(panel,/Date\.parse\(e\.atUTC\)>Date\.now\(\)\+32\*60_000/);
  assert.match(panel,/fetch\("\/api\/cloud\/news\/reminders"/);
  assert.match(panel,/Ingatkan lewat Telegram/);
  assert.match(panel,/Batalkan/);
  assert.match(macro,/OfficialMacroReminderPanel/);
  assert.match(macro,/calendar\?\.status==="AVAILABLE"/);
});
