import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {goldNewsDateKey,selectGoldNewsEvents}
  from "../src/lib/gold-news-history.ts";
import {buildGoldHighImpactNewsHub} from "../src/lib/gold-high-impact-hub.ts";
import {parseFedMeetings} from "../src/lib/us-official-macro.ts";
import {parseBeaOfficialSchedule} from "../src/lib/us-official-supplements.ts";
const now=new Date("2026-12-25T02:00:00.000Z");
const event=(kind,atUTC,opts={})=>({
  id:kind+":"+atUTC,kind,label:kind+" official release",
  releaseAtUTC:atUTC,officialScheduleVerified:true,
  allDayEastern:false,officialPublished:null,actual:null,
  estimate:null,previous:null,period:null,phase:"POST_RELEASE",
  direction:"WAIT",dataSource:"NONE",...opts,
});
const fixtures=[
  event("CPI","2026-12-10T13:30:00.000Z"),
  event("PPI","2026-12-15T13:30:00.000Z",{
    officialPublished:{metric:"HEADLINE_PPI_MOM",value:-0.1,
      source:"BLS_OFFICIAL_PRESS_RELEASE",period:"2026-11"}}),
  event("FOMC","2026-12-09T17:00:00.000Z",{allDayEastern:true}),
  event("GDP","2026-12-23T13:30:00.000Z"),
  event("PCE","2026-12-22T13:30:00.000Z"),
  event("NFP","2027-01-08T13:30:00.000Z",{phase:"PRE_RELEASE"}),
];
const choose=(change={})=>selectGoldNewsEvents(fixtures,{
  mode:"ALL",family:"ALL",kind:"ALL",date:"",...change,
},now);
test("every news type appears in the exact same historical timeline, not CPI/PPI-only UI",()=>{
  const results=choose();
  assert.deepEqual(results.map(x=>x.kind),
    ["GDP","PCE","PPI","CPI","FOMC","NFP"]);
  assert.equal(results.find(x=>x.kind==="PPI").officialPublished.value,-0.1);
  assert.equal(results.find(x=>x.kind==="FOMC").actual,null);
});
test("past/upcoming and exact WITA date select all news kinds equally",()=>{
  assert.deepEqual(choose({mode:"PAST"}).map(x=>x.kind),
    ["GDP","PCE","PPI","CPI","FOMC"]);
  assert.deepEqual(choose({mode:"UPCOMING"}).map(x=>x.kind),["NFP"]);
  assert.deepEqual(choose({date:"2026-12-23"}).map(x=>x.kind),["GDP"]);
  assert.deepEqual(choose({date:"2026-12-15"}).map(x=>x.kind),["PPI"]);
  assert.deepEqual(choose({kind:"PCE"}).map(x=>x.kind),["PCE"]);
  assert.deepEqual(choose({family:"INFLATION"}).map(x=>x.kind),["PCE","PPI","CPI"]);
  assert.deepEqual(choose({kind:"FOMC",date:"2026-12-09"}).map(x=>x.kind),["FOMC"]);
});
test("official all-day FOMC date is Eastern rather than a fabricated WITA statement clock",()=>{
  const evt=event("FOMC","2026-12-10T05:00:00.000Z",
    {allDayEastern:true});
  assert.equal(goldNewsDateKey(evt),"2026-12-10");
  assert.equal(goldNewsDateKey(event("GDP","2026-12-23T23:30:00Z")),"2026-12-24");
});
test("official Fed meeting calendar includes past meetings while never treating minutes as meetings",()=>{
  const fed="<h2>2026 FOMC Meetings</h2><p>October 27-28</p>"+
    "<p>December 8-9</p><p>Minutes Released December 16, 2026</p>"+
    "<h2>2027 FOMC Meetings</h2><p>January 26-27</p>";
  const dates=parseFedMeetings(fed,now);
  assert.ok(dates.some(x=>x.kind==="FOMC"&&x.atUTC.startsWith("2026-12-09")));
  assert.ok(dates.some(x=>x.atUTC.startsWith("2027-01-27")));
  assert.ok(!dates.some(x=>x.atUTC.startsWith("2026-12-16")));
});
test("BEA GDP and PCE releases from past days remain selectable",()=>{
  const html="<html>Release Schedule "+
    "December 21 8:30 AM News GDP (Third Estimate), third quarter 2026 View "+
    "December 23 8:30 AM News Personal Income and Outlays, November 2026 View"+
    "</html>";
  const r=parseBeaOfficialSchedule(html,now,2026);
  assert.deepEqual(r.map(x=>x.kind),["GDP","PCE"]);
});
test("hub retains all source-verified categories 60 days, no invented GDP/PCE numbers",()=>{
  const calendar={source:"OFFICIAL_BLS_FED",status:"PARTIAL",
    fetchedAtUTC:now.toISOString(),
    fromUTC:"2026-10-01T00:00:00.000Z",
    throughUTC:"2027-02-01T00:00:00.000Z",
    reason:null,
    events:fixtures.filter(x=>x.kind!=="NFP").map(x=>({
      id:"BLS:"+x.id,kind:x.kind,label:x.label,atUTC:x.releaseAtUTC,
      actual:null,previous:null,estimate:null,country:"US",
      allDayEastern:x.allDayEastern,
    })),
  };
  const result=buildGoldHighImpactNewsHub(calendar,null,now);
  assert.deepEqual(result.events.map(x=>x.kind),["FOMC","CPI","PPI","PCE","GDP"]);
  assert.equal(result.events.find(x=>x.kind==="GDP").actual,null);
  assert.equal(result.events.find(x=>x.kind==="PCE").estimate,null);
  assert.equal(result.orderAction,"WAIT");
  assert.equal(result.tradeReady,false);
});
test("news page uses unified history filters and removes separate CPI/PPI quick cards",()=>{
  const ui=readFileSync(new URL("../src/components/gold-high-impact-news-analyzer-panel.tsx",import.meta.url),"utf8");
  assert.match(ui,/selectGoldNewsEvents/);
  assert.match(ui,/Riwayat rilis/);
  assert.match(ui,/type="date"/);
  assert.match(ui,/goldNewsDateKey/);
  assert.doesNotMatch(ui,/Pilihan cepat CPI PPI/);
  assert.doesNotMatch(ui,/quickMacro/);
});
