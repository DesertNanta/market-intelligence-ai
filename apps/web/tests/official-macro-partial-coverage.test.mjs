import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fetchOfficialUsCalendar} from "../src/lib/us-official-macro.ts";
import {assessUsNewsGuard,normalizeUsMacroEvents} from "../src/lib/us-macro-high-impact.ts";
import {buildGoldHighImpactNewsHub} from "../src/lib/gold-high-impact-hub.ts";

const date=new Date("2026-12-15T13:15:00Z");
const bls=[
  "BEGIN:VCALENDAR","VERSION:2.0",
  "BEGIN:VEVENT","SUMMARY:Producer Price Index for November 2026",
  "DTSTART;TZID=America/New_York:20261215T083000","END:VEVENT",
  "END:VCALENDAR",
].join("\n");
const fed="<html><h3>2026 FOMC Meetings</h3>"+
  "<p>December 15-16*</p><h3>2027 FOMC Meetings</h3>"+
  "<p>January 26-27</p></html>";
const fetcher=(blsOkay,fedOkay)=>async url=>{
  if(url.endsWith("/bls.ics"))return new Response(blsOkay?bls:"Forbidden",{
    status:blsOkay?200:403});
  if(url.includes("fomccalendars"))return new Response(fedOkay?fed:"Forbidden",{
    status:fedOkay?200:403});
  return new Response("Denied",{status:403});
};
const file=(p)=>readFileSync(new URL(p,import.meta.url),"utf8");

test("verified BLS PPI is retained when Fed fails, but trading calendar is still UNVERIFIED",async()=>{
  const cal=await fetchOfficialUsCalendar(date,fetcher(true,false));
  assert.equal(cal.status,"PARTIAL");
  assert.equal(cal.events.length,1);
  assert.equal(cal.events[0].kind,"PPI");
  assert.equal(cal.primaryCoverage?.bls,"AVAILABLE");
  assert.equal(cal.primaryCoverage?.fed,"UNVERIFIED");
  assert.equal(assessUsNewsGuard(cal,date).status,"BLACKOUT");
  const after=new Date("2026-12-15T16:00:00Z");
  assert.equal(assessUsNewsGuard({...cal,fetchedAtUTC:after.toISOString()},after)
    .status,"CALENDAR_UNVERIFIED");
});

test("FOMC meeting date stays visible if BLS is unavailable without inventing a statement clock",async()=>{
  const time=new Date("2026-12-16T18:00:00Z");
  const cal=await fetchOfficialUsCalendar(time,fetcher(false,true));
  assert.equal(cal.status,"PARTIAL");
  assert.equal(cal.primaryCoverage?.bls,"UNVERIFIED");
  assert.equal(cal.primaryCoverage?.fed,"AVAILABLE");
  assert.ok(cal.events.length>=1);
  assert.ok(cal.events.every(e=>e.kind==="FOMC"));
  assert.ok(cal.events.every(e=>e.allDayEastern===true));
  assert.equal(assessUsNewsGuard(cal,time).status,"BLACKOUT");
});

test("both official primary sources failing yields UNAVAILABLE, never an empty safe calendar",async()=>{
  const cal=await fetchOfficialUsCalendar(date,fetcher(false,false));
  assert.equal(cal.status,"UNAVAILABLE");
  assert.equal(cal.events.length,0);
  assert.equal(assessUsNewsGuard(cal,date).status,"CALENDAR_UNVERIFIED");
});

test("all-high-impact Gold hub retains authentic BLS events under PARTIAL status",async()=>{
  const official=await fetchOfficialUsCalendar(date,fetcher(true,false));
  const provider={
    source:"EODHD_ECONOMIC_EVENTS",status:"AVAILABLE",
    fetchedAtUTC:date.toISOString(),fromUTC:"2026-12-15T00:00:00Z",
    throughUTC:"2026-12-25T00:00:00Z",reason:null,
    events:normalizeUsMacroEvents([
      {country:"US",type:"Producer Price Index",date:"2026-12-15 13:30:00",
        estimate:0.3,previous:0.2,actual:null},
    ]),
  };
  const hub=buildGoldHighImpactNewsHub(official,provider,date);
  assert.equal(hub.officialCalendarStatus,"PARTIAL");
  assert.equal(hub.officialSourceHealth.bls,"AVAILABLE");
  assert.equal(hub.officialSourceHealth.fed,"UNVERIFIED");
  assert.equal(hub.events.length,1);
  assert.equal(hub.events[0].officialScheduleVerified,true);
  assert.equal(hub.events[0].phase,"BLACKOUT");
  assert.equal(hub.events[0].direction,"WAIT");
  assert.equal(hub.orderAction,"WAIT");
  assert.equal(hub.tradeReady,false);
  assert.equal(hub.automaticOrders,false);
});

test("authenticated routes and user interfaces distinguish PARTIAL from AVAILABLE",()=>{
  const news=file("../src/components/us-macro-news-panel.tsx");
  const gold=file("../src/components/gold-high-impact-news-analyzer-panel.tsx");
  const reminder=file("../src/app/api/cloud/news/reminders/route.ts");
  const blsResult=file("../src/app/api/macro/gold-high-impact/bls-results/route.ts");
  assert.match(news,/calendar\?\.status==="PARTIAL"/);
  assert.match(news,/NEWS UNVERIFIED/);
  assert.match(news,/OfficialMacroReminderPanel/);
  assert.match(gold,/SEBAGIAN TERHUBUNG/);
  assert.match(gold,/officialSourceHealth\.bls/);
  assert.match(reminder,/fetchOfficialUsCalendar\(now\)/);
  assert.match(reminder,/\["AVAILABLE","PARTIAL"\]\.includes\(official\.status\)/);
  assert.match(blsResult,/\["AVAILABLE","PARTIAL"\]\.includes\(official\.status\)/);
  assert.match(blsResult,/event\.id\.startsWith\("BLS:"\)/);
  assert.doesNotMatch(reminder,/orderSend|placeOrder|service_role/);
});


test("BEA-only GDP/PCE history remains visible with PARTIAL status if BLS/Fed are blocked",async()=>{
  const now=new Date("2026-12-25T02:00:00.000Z");
  const sample="<html><h1>Release Schedule</h1>"+
    "<p>December 21 8:30 AM News GDP (Third Estimate), third quarter 2026 View</p>"+
    "<p>December 23 8:30 AM News Personal Income and Outlays, November 2026 View</p>"+
    "</html>";
  const onlyBEA=async url=>
    new Response(url==="https://www.bea.gov/news/schedule/full"?sample:"Forbidden",
      {status:url==="https://www.bea.gov/news/schedule/full"?200:403});
  const response=await fetchOfficialUsCalendar(now,onlyBEA);
  assert.equal(response.status,"PARTIAL");
  assert.deepEqual(response.events.map(x=>x.kind),["GDP","PCE"]);
  assert.equal(response.primaryCoverage.bls,"UNVERIFIED");
  assert.equal(response.primaryCoverage.fed,"UNVERIFIED");
  assert.equal(response.supplementaryCoverage.bea,"AVAILABLE");
  assert.equal(assessUsNewsGuard(response,now).status,"CALENDAR_UNVERIFIED");
});
