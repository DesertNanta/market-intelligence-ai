import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseBlsOfficialCalendar} from "../src/lib/us-official-macro.ts";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const migration=read("../../../supabase/migrations/20261215151000_macro_telegram_jolts_eci.sql");
const api=read("../src/app/api/cloud/news/reminders/route.ts");
const ui=read("../src/components/official-macro-reminder-panel.tsx");
test("JOLTS and ECI are opt-in BLS verified kinds, no broad arbitrary event injection",()=>{
  assert.match(migration,/cloud_us_macro_reminders_kind_check/);
  assert.match(migration,/JOLTS','ECI/);
  assert.match(migration,/RETAIL_SALES/);
  assert.doesNotMatch(migration,/disable row level security|drop policy|delete from|insert into|market_gold_alert_cycle/);
  assert.match(api,/\["CPI","PPI","NFP","PCE","GDP","RETAIL_SALES","JOLTS","ECI"\]/);
  assert.match(api,/fetchOfficialUsCalendar\(now\)/);
  assert.match(api,/event\.allDayEastern/);
  assert.match(api,/TELEGRAM_NOT_ENABLED/);
  assert.match(ui,/JOLTS","ECI/);
  assert.doesNotMatch(api,/placeOrder|sendOrder|service_role|NEXT_PUBLIC_TELEGRAM/);
});
test("both categories exist only when BLS gives a timed official release",()=>{
  const now=new Date("2026-12-15T12:00:00Z");
  const ics=["BEGIN:VCALENDAR",
    "BEGIN:VEVENT","SUMMARY:Job Openings and Labor Turnover Survey for October 2026",
    "DTSTART;TZID=America/New_York:20261216T100000","END:VEVENT",
    "BEGIN:VEVENT","SUMMARY:Employment Cost Index for November 2026",
    "DTSTART;TZID=America/New_York:20261218T083000","END:VEVENT",
    "END:VCALENDAR"].join("\n");
  const events=parseBlsOfficialCalendar(ics,now);
  assert.deepEqual(events.map(e=>e.kind),["JOLTS","ECI"]);
  assert.ok(events.every(e=>!e.allDayEastern&&e.actual===null&&
    e.estimate===null&&e.id.startsWith("BLS:")));
});
