import test from "node:test";
import assert from "node:assert/strict";
import {parseBlsOfficialMonthlyHtml,fetchOfficialUsCalendar}
  from "../src/lib/us-official-macro.ts";
import {parseOfficialBlsReferenceMonth}
  from "../src/lib/gold-official-bls-results.ts";

const now=new Date("2026-12-15T03:00:00Z");
const monthly="<html><h1>December 2026</h1><p>Date Time Release</p>"+
  "<p>Tuesday, December 15, 2026 08:30 AM Producer Price Index for November 2026</p>"+
  "<p>Wednesday, December 16, 2026 08:30 AM Consumer Price Index for November 2026</p>"+
  "<p>All times on calendar are Eastern Time.</p></html>";
const icsOf=(reference="")=>[
  "BEGIN:VCALENDAR","VERSION:2.0",
  "BEGIN:VEVENT","SUMMARY:Producer Price Index"+reference,
  "DTSTART;TZID=America/New_York:20261215T083000","END:VEVENT",
  "BEGIN:VEVENT","SUMMARY:Consumer Price Index",
  "DTSTART;TZID=America/New_York:20261216T083000","END:VEVENT",
  "END:VCALENDAR",
].join("\n");
const fed="<html><h3>2026 FOMC Meetings</h3><p>December 15-16*</p>"+
 "<h3>2027 FOMC Meetings</h3><p>January 26-27</p></html>";
const source=(ics)=>async url=>{
  if(url.endsWith("/bls.ics"))return new Response(ics,{status:200});
  if(url.endsWith("/12_sched_list.htm"))return new Response(monthly,{status:200});
  if(url.includes("fomccalendars"))return new Response(fed,{status:200});
  return new Response("No source",{status:403});
};

test("official BLS monthly list retains source-specific reference month, not release month",()=>{
  const items=parseBlsOfficialMonthlyHtml(monthly,now);
  assert.equal(items.length,2);
  assert.equal(items[0].label,"Producer Price Index for November 2026");
  assert.equal(items[1].label,"Consumer Price Index for November 2026");
  assert.equal(items[0].atUTC,"2026-12-15T13:30:00.000Z");
  assert.equal(parseOfficialBlsReferenceMonth(items[0].label),"2026-11");
  assert.notEqual("2026-12",parseOfficialBlsReferenceMonth(items[0].label));
});

test("unqualified BLS iCal events adopt only exactly matched BLS monthly schedule metadata",async()=>{
  const result=await fetchOfficialUsCalendar(now,source(icsOf()));
  assert.equal(result.status,"AVAILABLE");
  const ppi=result.events.find(e=>e.kind==="PPI");
  assert.ok(ppi);
  assert.equal(ppi.label,"Producer Price Index for November 2026");
  assert.equal(parseOfficialBlsReferenceMonth(ppi.label),"2026-11");
  assert.equal(ppi.actual,null);
  assert.equal(ppi.estimate,null);
});

test("conflicting reference months between two official formats fail closed",async()=>{
  const result=await fetchOfficialUsCalendar(now,
    source(icsOf(" for October 2026")));
  assert.equal(result.status,"AVAILABLE");
  const ppi=result.events.find(e=>e.kind==="PPI");
  assert.ok(ppi);
  assert.equal(ppi.kind,"PPI");
  assert.equal(ppi.atUTC,"2026-12-15T13:30:00.000Z");
  assert.equal(parseOfficialBlsReferenceMonth(ppi.label),null);
});

test("unverified HTML dates cannot inject reference periods into iCal events",async()=>{
  const forged="<html><h1>December 2026</h1><p>Date Time Release</p>"+
    "<p>Tuesday, December 15, 2026 10:00 AM Producer Price Index for November 2026</p>"+
    "<p>All times on calendar are Eastern Time.</p></html>";
  const fetcher=async url=>{
    if(url.endsWith("/bls.ics"))return new Response(icsOf(),{status:200});
    if(url.endsWith("/12_sched_list.htm"))return new Response(forged,{status:200});
    if(url.includes("fomccalendars"))return new Response(fed,{status:200});
    return new Response("No source",{status:403});
  };
  const result=await fetchOfficialUsCalendar(now,fetcher);
  const ppi=result.events.find(e=>e.kind==="PPI");
  assert.ok(ppi);
  assert.equal(parseOfficialBlsReferenceMonth(ppi.label),null);
});
