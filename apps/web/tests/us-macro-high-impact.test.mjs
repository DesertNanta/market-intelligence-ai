import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyUsMacro,normalizeUsMacroEvents,
  assessUsNewsGuard,newsScenario,interpretUsMacroSurprise,
} from "../src/lib/us-macro-high-impact.ts";
const now=new Date("2026-12-12T12:00:00.000Z");
const rows=[
  {type:"Consumer Price Index CPI",date:"2026-12-12 12:20:00",
    country:"US",actual:null,estimate:2.5,previous:2.4,period:"Nov"},
  {type:"Nonfarm Payrolls",date:"2026-12-16 13:30:00",
    country:"US",actual:null,estimate:110,previous:90},
  {type:"Retail Sales",date:"2026-12-19 13:30:00",
    country:"US",estimate:0.3,previous:0.1},
  {type:"Core CPI",date:"2026-12-11 12:30:00",
    country:"JP",estimate:2,previous:1.8},
  {type:"Unknown Treasury speech",date:"2026-12-20 12:00:00",
    country:"US",estimate:null},
];
const calendar=(overrides={})=>({
  source:"EODHD_ECONOMIC_EVENTS",status:"AVAILABLE",
  fetchedAtUTC:"2026-12-12T11:58:00.000Z",
  fromUTC:"2026-12-11T00:00:00.000Z",
  throughUTC:"2026-12-22T23:59:59.000Z",
  events:normalizeUsMacroEvents(rows),reason:null,
  ...overrides,
});
test("classifies CPI/NFP/FOMC/PCE/PPI/GDP/retail, not arbitrary news",()=>{
  assert.equal(classifyUsMacro("Core CPI (YoY)"),"CPI");
  assert.equal(classifyUsMacro("Employment Situation"),"NFP");
  assert.equal(classifyUsMacro("FOMC Rate Decision"),"FOMC");
  assert.equal(classifyUsMacro("Core PCE Price Index"),"PCE");
  assert.equal(classifyUsMacro("Producer Price Index PPI"),"PPI");
  assert.equal(classifyUsMacro("GDP Growth"),"GDP");
  assert.equal(classifyUsMacro("Retail Sales (MoM)"),"RETAIL_SALES");
  assert.equal(classifyUsMacro("Federal Reserve member speech"),null);
});
test("provider UTC timestamp, numeric forecast, US filter and unique event keys are preserved",()=>{
  const normalized=normalizeUsMacroEvents([...rows,rows[0]]);
  assert.equal(normalized.length,3);
  assert.equal(normalized[0].kind,"CPI");
  assert.equal(normalized[0].atUTC,"2026-12-12T12:20:00.000Z");
  assert.equal(normalized[0].actual,null);
  assert.equal(normalized[0].estimate,2.5);
  assert.ok(normalized.every(e=>e.priority==="HIGH_CATEGORY_HEURISTIC"));
  assert.equal(normalizeUsMacroEvents([{
    country:"US",type:"CPI",date:"2026-02-30 12:30:00",
  }]).length,0);
  assert.throws(()=>normalizeUsMacroEvents({data:rows}),/Invalid/);
  assert.throws(()=>normalizeUsMacroEvents(Array.from({length:1001},()=>rows[0])),/Invalid/);
});
test("news guard blocks 30 minutes before and 45 minutes after a high category event",()=>{
  const blocked=assessUsNewsGuard(calendar(),now);
  assert.equal(blocked.status,"BLACKOUT");
  assert.equal(blocked.activeEvent.kind,"CPI");
  const after=new Date("2026-12-12T13:06:00.000Z");
  assert.equal(assessUsNewsGuard(calendar({fetchedAtUTC:after.toISOString()}),after)
    .status,"NO_BLACKOUT_DETECTED");
  assert.equal(assessUsNewsGuard(calendar(),new Date("2026-12-12T12:50:00Z")).status,
    "CALENDAR_UNVERIFIED"); // calendar exceeded 35-minute freshness
});
test("unknown, expired and unavailable economic calendars must not look news-cleared",()=>{
  assert.equal(assessUsNewsGuard(null,now).status,"CALENDAR_UNVERIFIED");
  assert.equal(assessUsNewsGuard(calendar({status:"UNAVAILABLE"}),now).status,"CALENDAR_UNVERIFIED");
  assert.equal(assessUsNewsGuard(calendar({fetchedAtUTC:"2026-12-12T10:00:00Z"}),now).status,"CALENDAR_UNVERIFIED");
  assert.equal(assessUsNewsGuard(calendar({throughUTC:"2026-12-12T12:01:00Z"}),now).status,"CALENDAR_UNVERIFIED");
  const missing={...calendar(),events:[{...calendar().events[0],priority:"UNKNOWN"}]};
  assert.equal(assessUsNewsGuard(missing,now).status,"CALENDAR_UNVERIFIED");
});
test("scenario analysis explicitly distinguishes conditional macro effect from BUY/SELL order",()=>{
  for(const kind of ["CPI","NFP","FOMC","PCE","PPI","GDP","RETAIL_SALES"]){
    const explanation=newsScenario(kind);
    assert.ok(explanation.length>30);
    assert.ok(!explanation.includes("BUY NOW"));
  }
});

test("post-release inflation and payroll surprises are only conditional pressures, never BUY or SELL",()=>{
  const e=normalizeUsMacroEvents(rows)[0];
  const before=interpretUsMacroSurprise(e,new Date("2026-12-12T12:19:00Z"));
  assert.equal(before.status,"NOT_RELEASED");
  const after=new Date("2026-12-12T12:21:00Z");
  assert.equal(interpretUsMacroSurprise(e,after).status,"NO_VERIFIED_SURPRISE");
  const upside=interpretUsMacroSurprise({...e,actual:2.9},after);
  assert.equal(upside.status,"GOLD_DOWN_PRESSURE");
  assert.match(upside.text,/Bukan perintah SELL/);
  const downside=interpretUsMacroSurprise({...e,actual:2.1},after);
  assert.equal(downside.status,"GOLD_UP_PRESSURE");
  assert.match(downside.text,/Bukan perintah BUY/);
  const fomc={...e,kind:"FOMC",label:"FOMC Rate Decision",actual:4,estimate:3.75};
  assert.equal(interpretUsMacroSurprise(fomc,after).status,"MULTI_FACTOR");
});
