import test from "node:test";
import assert from "node:assert/strict";
import {
  parseBlsIcal,parseFomcMeetingDays,easternDateOf,
  composeOfficialMacroCalendar,loadOfficialMacroCalendar,
} from "../src/lib/official-macro-calendar.ts";

const blsIcs=[
  "BEGIN:VCALENDAR","VERSION:2.0",
  "BEGIN:VEVENT","UID:cpi-dec",
  "SUMMARY:Consumer Price Index for November 2026",
  "DTSTART;TZID=America/New_York:20261210T083000",
  "END:VEVENT",
  "BEGIN:VEVENT","UID:nfp-dec",
  "SUMMARY:Employment Situation for November 2026",
  "DTSTART:20261204T133000Z","END:VEVENT",
  "BEGIN:VEVENT","UID:ppi-dec",
  "SUMMARY:Producer Price Index for November 2026",
  "DTSTART;TZID=US/Eastern:20261215T083000",
  "END:VEVENT",
  "BEGIN:VEVENT","UID:other",
  "SUMMARY:County Employment and Wages",
  "DTSTART:20261202T100000","END:VEVENT","END:VCALENDAR",
].join("\r\n");
const fedHtml=`<html><body><h4>2026 FOMC Meetings</h4>
<div>January</div><div>27-28</div>
<div>December</div><div>8-9*</div><p>Statement</p>
<h4>2025 FOMC Meetings</h4><div>December</div>9-10
<h4>2027 FOMC Meetings</h4><div>January</div>26-27
<div>March</div>16-17
<p>Last Update July 29, 2026</p></body></html>`;

test("BLS official iCalendar categorizes CPI NFP PPI, excludes unrelated releases and converts EST to UTC",()=>{
  const events=parseBlsIcal(blsIcs);
  assert.equal(events.length,3);
  assert.deepEqual(events.map(x=>x.kind),["NFP","CPI","PPI"]);
  const cpi=events.find(x=>x.kind==="CPI");
  assert.equal(cpi.startsAtIso,"2026-12-10T13:30:00.000Z");
  assert.equal(cpi.easternDate,"2026-12-10");
  assert.equal(cpi.precision,"TIMED");
  assert.equal(events.find(x=>x.kind==="NFP").startsAtIso,"2026-12-04T13:30:00.000Z");
  assert.equal(events.find(x=>x.kind==="PPI").startsAtIso,"2026-12-15T13:30:00.000Z");
  assert.ok(events.every(x=>x.sourceUrl.startsWith("https://www.bls.gov/")));
});

test("BLS Eastern summer daylight-saving timezone converts dynamically, not static UTC-5",()=>{
  const ics=`BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Consumer Price Index
DTSTART;TZID=America/New_York:20260714T083000
END:VEVENT
END:VCALENDAR`;
  const [event]=parseBlsIcal(ics);
  assert.equal(event.startsAtIso,"2026-07-14T12:30:00.000Z");
});

test("Fed parser captures only official meeting dates, not guessed 2pm statement timestamps",()=>{
  const events=parseFomcMeetingDays(fedHtml,[2026,2027]);
  assert.ok(events.some(x=>x.easternDate==="2026-12-08"));
  assert.ok(events.some(x=>x.easternDate==="2026-12-09"));
  assert.ok(events.some(x=>x.easternDate==="2027-03-17"));
  assert.ok(!events.some(x=>x.easternDate==="2025-12-10"));
  assert.ok(events.every(x=>x.kind==="FOMC_MEETING"&&x.startsAtIso===null&&x.precision==="DATE_ONLY"));
  assert.ok(events.every(x=>x.sourceUrl.includes("federalreserve.gov")));
});

test("90 minutes before NFP and 30 after create blackout, but no fake broker clearance later",()=>{
  const events=parseBlsIcal(blsIcs);
  const fed=parseFomcMeetingDays(fedHtml,[2026,2027]);
  const before=composeOfficialMacroCalendar(events,fed,new Date("2026-12-04T12:00:00Z"));
  assert.equal(before.status,"AVAILABLE");
  assert.equal(before.risk,"BLACKOUT");
  assert.ok(before.blackoutEvents.some(x=>x.kind==="NFP"));
  const during=composeOfficialMacroCalendar(events,fed,new Date("2026-12-04T14:00:00Z"));
  assert.equal(during.risk,"BLACKOUT");
  const after=composeOfficialMacroCalendar(events,fed,new Date("2026-12-04T14:01:00Z"));
  assert.equal(after.risk,"MONITOR");
  assert.equal(after.blackoutEvents.length,0);
});

test("FOMC meeting dates blackout the entire Eastern date, never assume policy statement hour",()=>{
  const fed=parseFomcMeetingDays(fedHtml,[2026,2027]);
  const snapshot=composeOfficialMacroCalendar(parseBlsIcal(blsIcs),fed,
    new Date("2026-12-09T22:00:00Z"));
  assert.equal(easternDateOf(new Date("2026-12-09T22:00:00Z")),"2026-12-09");
  assert.equal(snapshot.risk,"BLACKOUT");
  assert.ok(snapshot.blackoutEvents.some(x=>x.kind==="FOMC_MEETING"));
});

test("one missing official source is UNKNOWN outside known blackout, not falsely clear",()=>{
  const events=parseBlsIcal(blsIcs);
  const partial=composeOfficialMacroCalendar(events,null,new Date("2026-12-03T13:00:00Z"));
  assert.equal(partial.status,"PARTIAL");
  assert.equal(partial.risk,"UNKNOWN");
  assert.equal(partial.sourceStatus.FED,"UNAVAILABLE");
  const empty=composeOfficialMacroCalendar(null,null,new Date("2026-12-03T13:00:00Z"));
  assert.equal(empty.risk,"UNKNOWN");
  assert.equal(empty.status,"UNAVAILABLE");
});

test("malformed ICS/HTML feeds fail closed and no unsupported TZID is silently converted",()=>{
  assert.throws(()=>parseBlsIcal("<html>BLOCKED</html>"),/iCalendar/);
  assert.throws(()=>parseBlsIcal("BEGIN:VCALENDAR\nEND:VCALENDAR"),/tidak berisi/);
  assert.throws(()=>parseFomcMeetingDays("<html>not meeting data</html>",[2026]),/tidak terbaca/);
  const unsupported=`BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Employment Situation
DTSTART;TZID=Asia/Makassar:20261204T083000
END:VEVENT
END:VCALENDAR`;
  assert.throws(()=>parseBlsIcal(unsupported),/dikenali/);
});

test("official loader uses only two fixed government URLs, returns UNKNOWN on fetch failure",async()=>{
  const called=[];
  const fetcher=async(url,options)=>{
    called.push({url,options});
    if(url.includes("bls.gov"))return new Response(blsIcs,{status:200});
    return new Response("access denied",{status:503});
  };
  const snapshot=await loadOfficialMacroCalendar(new Date("2026-12-03T13:00:00Z"),fetcher);
  assert.equal(snapshot.status,"PARTIAL");
  assert.equal(snapshot.risk,"UNKNOWN");
  assert.equal(called.length,2);
  assert.ok(called.every(c=>c.url.startsWith("https://www.")&&c.options.redirect==="error"));
  assert.ok(called.every(c=>!String(c.url).includes("api_token")));
});

test("both official feeds parse and return a dated schedule with no authentication data",async()=>{
  const fetcher=async(url)=>new Response(url.includes("bls.gov")?blsIcs:fedHtml,{status:200});
  const snapshot=await loadOfficialMacroCalendar(new Date("2026-12-03T13:00:00Z"),fetcher);
  assert.equal(snapshot.status,"AVAILABLE");
  assert.equal(snapshot.risk,"MONITOR");
  assert.ok(snapshot.upcomingEvents.some(x=>x.kind==="NFP"));
  assert.ok(snapshot.upcomingEvents.some(x=>x.kind==="FOMC_MEETING"));
  assert.ok(snapshot.inspectedEventCount>=7);
  assert.ok(!/api_token|authUser|sessionCookie/.test(JSON.stringify(snapshot)));
});
