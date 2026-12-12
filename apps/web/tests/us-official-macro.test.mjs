import test from "node:test";
import assert from "node:assert/strict";
import {
  parseBlsOfficialCalendar,parseFedMeetings,parseBlsOfficialMonthlyHtml,fetchOfficialUsCalendar,
  easternCalendarDay,
} from "../src/lib/us-official-macro.ts";
import {assessUsNewsGuard} from "../src/lib/us-macro-high-impact.ts";

const asOf=new Date("2026-12-12T12:00:00Z");
const ics=[
"BEGIN:VCALENDAR","VERSION:2.0",
"BEGIN:VEVENT","SUMMARY:Producer Price Index for November 2026",
"DTSTART;TZID=America/New_York:20261215T083000","END:VEVENT",
"BEGIN:VEVENT","SUMMARY:Consumer Price Index for November 2026",
"DTSTART;TZID=America/New_York:20261210T083000","END:VEVENT",
"BEGIN:VEVENT","SUMMARY:Employment Situation for December 2026",
"DTSTART;TZID=America/New_York:20270108T083000","END:VEVENT",
"BEGIN:VEVENT","SUMMARY:Generic economic news",
"DTSTART;TZID=America/New_York:20261215T090000","END:VEVENT",
"END:VCALENDAR",
].join("\n");
const fedHtml=[
"<html><h3>2026 FOMC Meetings</h3>",
"<p>January</p><p>27-28</p><p>December</p><p>8-9*</p>",
"<h3>2025 FOMC Meetings</h3>",
"<p>January</p><p>28-29</p><p>Minutes Released January 27, 2026</p>",
"<h3>2027 FOMC Meetings</h3>",
"<p>January</p><p>26-27</p><p>March</p><p>16-17*</p>",
"<p>Minutes Released February 12, 2027</p></html>",
].join(" ");

test("official BLS calendar converts EST release to UTC, keeps only relevant future releases",()=>{
  const events=parseBlsOfficialCalendar(ics,asOf);
  assert.equal(events.length,2);
  assert.equal(events[0].kind,"PPI");
  assert.equal(events[0].atUTC,"2026-12-15T13:30:00.000Z");
  assert.equal(events[1].kind,"NFP");
  assert.equal(events[1].atUTC,"2027-01-08T13:30:00.000Z");
  assert.equal(events[0].estimate,null);
  assert.equal(events[0].actual,null);
});
test("official BLS calendar handles EDT daylight saving time",()=>{
  const july=[
  "BEGIN:VCALENDAR","BEGIN:VEVENT","SUMMARY:Consumer Price Index",
  "DTSTART;TZID=America/New_York:20270715T083000","END:VEVENT",
  "END:VCALENDAR"].join("\n");
  assert.equal(parseBlsOfficialCalendar(july,new Date("2027-07-01T00:00:00Z"))[0].atUTC,
    "2027-07-15T12:30:00.000Z");
});
test("official Fed calendar does not mislabel previous years or minutes dates as FOMC",()=>{
  const events=parseFedMeetings(fedHtml,asOf);
  assert.equal(events.length,1);
  assert.equal(events[0].kind,"FOMC");
  assert.equal(events[0].allDayEastern,true);
  assert.equal(easternCalendarDay(new Date(events[0].atUTC)),"2027-01-27");
  assert.ok(!events.some(e=>e.atUTC.startsWith("2026-01")));
  assert.ok(!events.some(e=>e.atUTC.startsWith("2027-02")));
});
test("official BLS/Fed source does not require an API key and blocks FOMC for full US day",async()=>{
  const fetched=[];
  const mock=async(url)=>{
    fetched.push(url);
    return new Response(url.endsWith(".ics")?ics:fedHtml,{status:200});
  };
  const response=await fetchOfficialUsCalendar(asOf,mock);
  assert.equal(response.source,"OFFICIAL_BLS_FED");
  assert.equal(response.status,"AVAILABLE");
  assert.equal(response.events.length,3);
  // iCalendar + two monthly backups + Fed are fetched concurrently.
  assert.equal(fetched.length,4);
  assert.ok(fetched.every(url=>url.startsWith("https://www.bls.gov/")||
      url.startsWith("https://www.federalreserve.gov/")));
  assert.equal(assessUsNewsGuard(response,new Date("2027-01-27T18:00:00Z")).status,
    "CALENDAR_UNVERIFIED");
  const renewed={...response,
    fetchedAtUTC:"2027-01-27T17:59:00Z",
    fromUTC:"2027-01-26T00:00:00Z",
    throughUTC:"2027-02-10T00:00:00Z",
  };
  const blocked=assessUsNewsGuard(renewed,new Date("2027-01-27T18:00:00Z"));
  assert.equal(blocked.status,"BLACKOUT");
  assert.equal(blocked.activeEvent.kind,"FOMC");
  assert.match(blocked.reason,/waktu statement belum diverifikasi/i);
});
test("Official source failure or incomplete Fed schedule => UNAVAILABLE rather than false clearance",async()=>{
  const deny=async()=>new Response("Error",{status:403});
  const result=await fetchOfficialUsCalendar(asOf,deny);
  assert.equal(result.status,"UNAVAILABLE");
  assert.equal(assessUsNewsGuard(result,asOf).status,"CALENDAR_UNVERIFIED");
  const blsOnly=async(url)=>new Response(url.endsWith(".ics")?ics:"<html>No data</html>",
    {status:200});
  assert.equal((await fetchOfficialUsCalendar(asOf,blsOnly)).status,"UNAVAILABLE");
  assert.throws(()=>parseBlsOfficialCalendar("invalid",asOf));
});

test("official BLS month-list fallback parses real-world row format and preserves ET-to-WITA accuracy",()=>{
  const html=[
    "<html><h1>December 2026</h1><div>Date Time Release</div>",
    "<p>Tuesday, December 15, 2026 08:30 AM Producer Price Index for November 2026</p>",
    "<p>Wednesday, December 16, 2026 10:00 AM Unknown Economic Data</p>",
    "<p>NOTE: All times on calendar are Eastern Time.</p></html>",
  ].join(" ");
  const results=parseBlsOfficialMonthlyHtml(html,asOf);
  assert.equal(results.length,1);
  assert.equal(results[0].kind,"PPI");
  assert.equal(results[0].atUTC,"2026-12-15T13:30:00.000Z");
});
test("when official BLS iCal is denied, the subscription-free monthly page may recover",async()=>{
  const monthly=[
    "<html><h1>December 2026</h1><p>Date Time Release</p>",
    "<p>Tuesday, December 15, 2026 08:30 AM Producer Price Index for November 2026</p>",
    "<p>NOTE: All times on calendar are Eastern Time.</p></html>",
  ].join("");
  const calls=[];
  const mock=async url=>{
    calls.push(url);
    if(url.endsWith("bls.ics"))return new Response("forbidden",{status:403});
    if(url.includes("fomccalendars"))return new Response(fedHtml,{status:200});
    if(url.endsWith("12_sched_list.htm"))return new Response(monthly,{status:200});
    return new Response("Forbidden",{status:403});
  };
  const result=await fetchOfficialUsCalendar(asOf,mock);
  assert.equal(result.status,"AVAILABLE");
  assert.ok(result.events.some(e=>e.kind==="PPI"));
  assert.ok(result.events.some(e=>e.kind==="FOMC"));
  assert.ok(calls.some(x=>x.includes("2026/12_sched_list.htm")));
  assert.ok(!JSON.stringify(result).includes("api_token"));
});
