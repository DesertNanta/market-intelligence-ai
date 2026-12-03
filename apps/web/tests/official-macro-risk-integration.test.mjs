import test from "node:test";
import assert from "node:assert/strict";
import {applyOfficialMacroSafety} from "../src/lib/gold-manual-readiness.ts";
import {composeOfficialMacroCalendar,parseBlsIcal,parseFomcMeetingDays}
  from "../src/lib/official-macro-calendar.ts";

const now=new Date("2026-12-03T07:00:00.000Z");
const completeManual={
  version:"MANUAL_XAU_EXECUTION_READINESS_V1",
  clearance:"MANUAL_REVIEW_REQUIRED",
  action:"NO_AUTOMATED_ORDER",
  findings:[{key:"MACRO",verdict:"WARN",explanation:"Manual check only"}],
};
const ics=`BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Consumer Price Index
DTSTART;TZID=America/New_York:20261210T083000
END:VEVENT
END:VCALENDAR`;
const fed=`<html><h4>2026 FOMC Meetings</h4>December 8-9*
<h4>2027 FOMC Meetings</h4>January 26-27</html>`;
const calendar=(when=now)=>composeOfficialMacroCalendar(
  parseBlsIcal(ics),parseFomcMeetingDays(fed,[2026,2027]),when);

test("complete recent official sources still allow only MANUAL_REVIEW_REQUIRED, never executable permission",()=>{
  const r=applyOfficialMacroSafety(completeManual,calendar(),now);
  assert.equal(r.clearance,"MANUAL_REVIEW_REQUIRED");
  assert.equal(r.action,"NO_AUTOMATED_ORDER");
  assert.ok(r.findings.some(x=>x.key==="OFFICIAL_CALENDAR"&&x.verdict==="WARN"));
});

test("missing, partial, stale or future official macro snapshot BLOCKS manual self-certification",()=>{
  const statuses=[
    null,composeOfficialMacroCalendar(parseBlsIcal(ics),null,now),
    calendar(new Date("2026-12-03T03:00:00.000Z")),
    calendar(new Date("2026-12-03T07:05:00.000Z")),
  ];
  for(const official of statuses){
    const r=applyOfficialMacroSafety(completeManual,official,now);
    assert.equal(r.clearance,"BLOCKED");
    assert.ok(r.findings.some(x=>x.key==="OFFICIAL_CALENDAR"&&x.verdict==="BLOCK"));
  }
});

test("known official FOMC blackout overrides otherwise perfect manual inputs",()=>{
  const eventTime=new Date("2026-12-09T15:00:00.000Z");
  const r=applyOfficialMacroSafety(completeManual,calendar(eventTime),eventTime);
  assert.equal(r.clearance,"BLOCKED");
  assert.ok(r.findings.some(x=>x.explanation.includes("BLACKOUT OTOMATIS")));
});

test("existing BLOCKED broker status stays BLOCKED even if official calendar is available",()=>{
  const already={...completeManual,clearance:"BLOCKED",
    findings:[...completeManual.findings,{key:"QUOTE",verdict:"BLOCK",explanation:"Bad broker quote"}]};
  const r=applyOfficialMacroSafety(already,calendar(),now);
  assert.equal(r.clearance,"BLOCKED");
  assert.ok(r.findings.some(x=>x.key==="QUOTE"&&x.verdict==="BLOCK"));
});

test("official integration never mutates user manual findings or source records",()=>{
  const cal=calendar();
  const serialized=JSON.stringify(completeManual)+JSON.stringify(cal);
  applyOfficialMacroSafety(completeManual,cal,now);
  assert.equal(JSON.stringify(completeManual)+JSON.stringify(cal),serialized);
});
