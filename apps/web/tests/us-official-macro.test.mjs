import test from "node:test";
import assert from "node:assert/strict";
import {
  parseBlsOfficialCalendar,parseFedMeetings,parseBlsOfficialMonthlyHtml,fetchOfficialUsCalendar,
  easternCalendarDay,
} from "../src/lib/us-official-macro.ts";
import {assessUsNewsGuard,classifyUsMacro} from "../src/lib/us-macro-high-impact.ts";
import {parseBeaOfficialSchedule,parseCensusRetailSchedule} from "../src/lib/us-official-supplements.ts";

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

test("official BLS calendar converts EST to UTC and keeps recent CPI/PPI releases",()=>{
  const events=parseBlsOfficialCalendar(ics,asOf);
  assert.equal(events.length,3);
  assert.deepEqual(events.map(e=>e.kind),["CPI","PPI","NFP"]);
  assert.equal(events[0].atUTC,"2026-12-10T13:30:00.000Z");
  assert.equal(events[1].atUTC,"2026-12-15T13:30:00.000Z");
  assert.equal(events[2].atUTC,"2027-01-08T13:30:00.000Z");
  assert.ok(events.every(e=>e.estimate===null&&e.actual===null));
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
  assert.equal(events.length,2);
  assert.ok(events.every(x=>x.kind==="FOMC"&&x.allDayEastern===true));
  assert.deepEqual(events.map(x=>easternCalendarDay(new Date(x.atUTC))).sort(),
    ["2026-12-09","2027-01-27"]);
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
  assert.equal(response.events.length,5);
  assert.ok(response.events.some(e=>e.kind==="FOMC"&&e.atUTC.startsWith("2026-12-09")));
  // iCalendar + three monthly backups + Fed, BEA and Census in parallel.
  assert.equal(fetched.length,8);
  assert.ok(fetched.every(url=>url.startsWith("https://www.bls.gov/")||
      url.startsWith("https://www.federalreserve.gov/")||
      url.startsWith("https://www.bea.gov/")||
      url.startsWith("https://www.census.gov/")));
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
test("Official source failure is UNAVAILABLE, BLS-only is PARTIAL without calendar clearance",async()=>{
  const deny=async()=>new Response("Error",{status:403});
  const result=await fetchOfficialUsCalendar(asOf,deny);
  assert.equal(result.status,"UNAVAILABLE");
  assert.equal(assessUsNewsGuard(result,asOf).status,"CALENDAR_UNVERIFIED");
  const blsOnly=async(url)=>new Response(url.endsWith(".ics")?ics:"<html>No data</html>",
    {status:200});
  const partial=await fetchOfficialUsCalendar(asOf,blsOnly);
  assert.equal(partial.status,"PARTIAL");
  assert.equal(partial.primaryCoverage?.bls,"AVAILABLE");
  assert.equal(partial.primaryCoverage?.fed,"UNVERIFIED");
  assert.equal(assessUsNewsGuard(partial,asOf).status,"CALENDAR_UNVERIFIED");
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

test("BEA official PCE source parses release at 08:30 ET, skips county GDP",()=>{
  const html="<html>Release Schedule <table><tr>December 23 8:30 AM News Personal Income and Outlays, November 2026 View</tr><tr>December 30 8:30 AM News GDP by County, 2025 View</tr></table></html>";
  const events=parseBeaOfficialSchedule(html,asOf,2026);
  assert.equal(events.length,1);
  assert.equal(events[0].kind,"PCE");
  assert.equal(events[0].atUTC,"2026-12-23T13:30:00.000Z");
  assert.equal(events[0].actual,null);
});
test("Census Retail Sales first advance table only, correctly DST-aware",()=>{
  const html="<html><h1>Advance Monthly Retail Trade Report</h1><p>Data Month Release Date at 8:30 am November 2026 December 16, 2026</p><h2>Monthly Retail Trade Report</h2><p>October 2026 December 16, 2026</p></html>";
  const result=parseCensusRetailSchedule(html,asOf);
  assert.equal(result.length,1);
  assert.equal(result[0].kind,"RETAIL_SALES");
  assert.equal(result[0].atUTC,"2026-12-16T13:30:00.000Z");
});
test("official additional government schedules cause research blackout, not invented actuals",async()=>{
  const bea="<html>Release Schedule December 23 8:30 AM News Personal Income and Outlays, November 2026 View</html>";
  const census="<html>Advance Monthly Retail Trade Report Data Month Release Date at 8:30 am November 2026 December 16, 2026</html>";
  const mock=async url=>new Response(url.endsWith(".ics")?ics:url.includes("fomccalendars")?fedHtml:url.includes("bea.gov")?bea:url.includes("census.gov")?census:"missing",{status:url.endsWith("_sched_list.htm")?403:200});
  const loaded=await fetchOfficialUsCalendar(asOf,mock);
  assert.equal(loaded.status,"AVAILABLE");
  assert.equal(loaded.supplementaryCoverage.bea,"AVAILABLE");
  assert.equal(loaded.supplementaryCoverage.census,"AVAILABLE");
  const when=new Date("2026-12-16T13:15:00Z");
  const guard=assessUsNewsGuard({...loaded,fetchedAtUTC:when.toISOString()},when);
  assert.equal(guard.status,"BLACKOUT");
  assert.equal(guard.activeEvent.kind,"RETAIL_SALES");
  assert.equal(guard.activeEvent.actual,null);
});

test("BEA official release title is classified as PCE and blackouts are conservative",()=>{
  assert.equal(classifyUsMacro("Personal Income and Outlays, November 2026"),"PCE");
  const now=new Date("2026-12-23T13:15:00Z");
  const bls=[{id:"BEA:PCE:2026-12-23T13:30:00.000Z",kind:"PCE",
    label:"Personal Income and Outlays, November 2026",
    atUTC:"2026-12-23T13:30:00.000Z",
    actual:null,estimate:null,previous:null,period:null,country:"US",
    priority:"HIGH_CATEGORY_HEURISTIC"}];
  const calendar={source:"OFFICIAL_BLS_FED",status:"AVAILABLE",
    fetchedAtUTC:now.toISOString(),fromUTC:"2026-12-22T00:00:00.000Z",
    throughUTC:"2027-01-06T00:00:00.000Z",events:bls,reason:null};
  const guard=assessUsNewsGuard(calendar,now);
  assert.equal(guard.status,"BLACKOUT");
  assert.equal(guard.activeEvent.kind,"PCE");
});

test("missing BEA or Census schedule never clears a Gold news gate",()=>{
  const now=new Date("2026-12-12T13:15:00Z");
  const base={source:"OFFICIAL_BLS_FED",status:"AVAILABLE",
    fetchedAtUTC:now.toISOString(),fromUTC:"2026-12-11T00:00:00.000Z",
    throughUTC:"2026-12-30T00:00:00.000Z",
    events:[],reason:null};
  const unverified=assessUsNewsGuard({...base,
    supplementaryCoverage:{bea:"AVAILABLE",census:"UNVERIFIED"}},now);
  assert.equal(unverified.status,"CALENDAR_UNVERIFIED");
  const fullyCovered=assessUsNewsGuard({...base,
    supplementaryCoverage:{bea:"AVAILABLE",census:"AVAILABLE"}},now);
  assert.equal(fullyCovered.status,"NO_BLACKOUT_DETECTED");
});
