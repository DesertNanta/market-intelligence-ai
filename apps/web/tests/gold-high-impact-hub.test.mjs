import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  GOLD_HIGH_IMPACT_CATALOG,buildGoldHighImpactNewsHub,simulateGoldNewsScenario,
} from "../src/lib/gold-high-impact-hub.ts";
import {classifyUsMacro,normalizeUsMacroEvents,
  interpretUsMacroSurprise} from "../src/lib/us-macro-high-impact.ts";
import {parseBlsOfficialCalendar,parseBlsOfficialMonthlyHtml}
  from "../src/lib/us-official-macro.ts";

const when=new Date("2026-12-16T14:20:00Z");
const officialBase={source:"OFFICIAL_BLS_FED",status:"AVAILABLE",
  fetchedAtUTC:when.toISOString(),
  fromUTC:"2026-12-12T00:00:00Z",
  throughUTC:"2027-01-08T00:00:00Z",reason:null,
};
const providerBase={source:"EODHD_ECONOMIC_EVENTS",status:"AVAILABLE",
  fetchedAtUTC:when.toISOString(),fromUTC:"2026-12-15T00:00:00Z",
  throughUTC:"2026-12-26T00:00:00Z",reason:null};
const event=(kind,label,atUTC,extra={})=>({
  id:`BLS:${kind}:${atUTC}`,kind,label,atUTC,
  country:"US",actual:null,estimate:null,previous:null,
  period:null,priority:"HIGH_CATEGORY_HEURISTIC",...extra,
});
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("catalog covers 18 distinct high-impact economic and unscheduled risk types",()=>{
  assert.equal(GOLD_HIGH_IMPACT_CATALOG.length,18);
  assert.equal(new Set(GOLD_HIGH_IMPACT_CATALOG.map(x=>x.kind)).size,18);
  for(const kind of ["CPI","PPI","PCE","NFP","FOMC","GDP","RETAIL_SALES",
    "JOLTS","UNEMPLOYMENT","JOBLESS_CLAIMS","ISM_MANUFACTURING",
    "ISM_SERVICES","ADP","ECI","DURABLE_GOODS","FED_SPEECH",
    "GEOPOLITICAL","TREASURY_AUCTION"])
    assert.ok(GOLD_HIGH_IMPACT_CATALOG.some(x=>x.kind===kind),kind);
  assert.ok(GOLD_HIGH_IMPACT_CATALOG.filter(x=>x.autoSchedule!=="SUPPORTED").length>=5);
});
test("extended classification recognizes official JOLTS and weekly claims but not generic Fed speech",()=>{
  assert.equal(classifyUsMacro("Job Openings and Labor Turnover Survey"),"JOLTS");
  assert.equal(classifyUsMacro("JOLTS Job Openings"),"JOLTS");
  assert.equal(classifyUsMacro("Unemployment Rate"),"UNEMPLOYMENT");
  assert.equal(classifyUsMacro("Initial Jobless Claims"),"JOBLESS_CLAIMS");
  assert.equal(classifyUsMacro("ISM Services PMI"),"ISM_SERVICES");
  assert.equal(classifyUsMacro("ISM Manufacturing PMI"),"ISM_MANUFACTURING");
  assert.equal(classifyUsMacro("ADP National Employment Report"),"ADP");
  assert.equal(classifyUsMacro("Employment Cost Index"),"ECI");
  assert.equal(classifyUsMacro("Durable Goods Orders"),"DURABLE_GOODS");
  assert.equal(classifyUsMacro("Federal Reserve member speech"),null);
});
test("BLS JOLTS/ECI official ICS and HTML parsing gains coverage without fake data",()=>{
  const ics=["BEGIN:VCALENDAR","BEGIN:VEVENT",
    "SUMMARY:Job Openings and Labor Turnover Survey",
    "DTSTART;TZID=America/New_York:20261217T100000","END:VEVENT",
    "BEGIN:VEVENT","SUMMARY:Employment Cost Index",
    "DTSTART;TZID=America/New_York:20261218T083000","END:VEVENT",
    "END:VCALENDAR"].join("\n");
  const events=parseBlsOfficialCalendar(ics,when);
  assert.deepEqual(events.map(x=>x.kind),["JOLTS","ECI"]);
  assert.ok(events.every(x=>x.actual===null&&x.estimate===null));
  const html="<html>Release Calendar Eastern Time Release "+
    "Thursday, December 17, 2026 10:00 AM Job Openings and Labor Turnover Survey "+
    "Friday, December 18, 2026 08:30 AM Employment Cost Index</html>";
  assert.deepEqual(parseBlsOfficialMonthlyHtml(html,when).map(x=>x.kind),
    ["JOLTS","ECI"]);
});
test("official NFP matched to provider numbers is pressure only after blackout, never entry",()=>{
  const at="2026-12-16T13:30:00.000Z";
  const official={...officialBase,events:[event("NFP","Employment Situation",at)]};
  const provider={...providerBase,events:normalizeUsMacroEvents([
    {country:"US",type:"Nonfarm Payrolls",date:"2026-12-16 13:30:00",
      actual:190,estimate:130,previous:110},
  ])};
  const r=buildGoldHighImpactNewsHub(official,provider,when);
  assert.equal(r.version,"GOLD_HIGH_IMPACT_HUB_V1");
  assert.equal(r.events.length,1);
  assert.equal(r.events[0].officialScheduleVerified,true);
  assert.equal(r.events[0].dataSource,"EODHD_ECONOMIC_EVENTS");
  assert.equal(r.events[0].direction,"GOLD_DOWN_PRESSURE");
  assert.equal(r.events[0].deltaActualForecast,60);
  assert.equal(r.orderAction,"WAIT");assert.equal(r.entry,null);
  assert.equal(r.tradeReady,false);assert.equal(r.confidence,null);
  const during=buildGoldHighImpactNewsHub(official,provider,
    new Date("2026-12-16T14:02:00Z"));
  assert.equal(during.events[0].phase,"BLACKOUT");
  assert.equal(during.events[0].direction,"WAIT");
});
test("vendor-only event does not masquerade as official verification or actionable gold direction",()=>{
  const e=normalizeUsMacroEvents([{country:"US",
    type:"ISM Services PMI",date:"2026-12-16 13:30:00",
    actual:56,estimate:52,previous:51}]);
  const report=buildGoldHighImpactNewsHub(
    {...officialBase,events:[]},{...providerBase,events:e},when);
  assert.equal(report.events[0].phase,"SCHEDULE_UNVERIFIED");
  assert.equal(report.events[0].officialScheduleVerified,false);
  assert.equal(report.events[0].direction,"WAIT");
  assert.equal(report.events[0].actual,56);
});
test("FOMC official meeting day never invents a statement time or bias",()=>{
  const x=event("FOMC","FOMC Meeting",
    "2026-12-16T05:00:00.000Z",{allDayEastern:true});
  const provider={...providerBase,events:normalizeUsMacroEvents([
    {country:"US",type:"FOMC Rate Decision",date:"2026-12-16 19:00:00",
      actual:4.5,estimate:4.75,previous:4.75},
  ])};
  const r=buildGoldHighImpactNewsHub({...officialBase,events:[x]},provider,
    new Date("2026-12-16T19:00:00.000Z"));
  assert.equal(r.events.length,1,"Never invent a separate official FOMC statement clock");
  assert.equal(r.events[0].phase,"BLACKOUT");
  assert.equal(r.events[0].direction,"WAIT");
  assert.equal(r.events[0].allDayEastern,true);
  assert.equal(r.events[0].actual,null);
});
test("labor surprise direction is inverse for unemployment, distinct from NFP",()=>{
  assert.equal(simulateGoldNewsScenario("NFP",100,120,180).status,
    "GOLD_DOWN_PRESSURE");
  assert.equal(simulateGoldNewsScenario("UNEMPLOYMENT",3.9,4.0,4.3).status,
    "GOLD_UP_PRESSURE");
  assert.equal(simulateGoldNewsScenario("JOBLESS_CLAIMS",200,215,230).status,
    "GOLD_UP_PRESSURE");
  assert.equal(simulateGoldNewsScenario("CPI",0.2,0.2,0.2).status,"NEUTRAL");
  assert.equal(simulateGoldNewsScenario("FOMC",5,4.75,4.75).status,"MULTI_FACTOR");
  assert.equal(simulateGoldNewsScenario("GEOPOLITICAL",1,2,3).status,"INCOMPLETE");
  const sample=event("UNEMPLOYMENT","Unemployment Rate",
    "2026-12-16T13:30:00Z",{actual:4.3,estimate:4});
  assert.equal(interpretUsMacroSurprise(sample,when).status,"GOLD_UP_PRESSURE");
});
test("unavailable official/provider inputs keep all figures null and distinguish coverage from dates",()=>{
  const r=buildGoldHighImpactNewsHub(null,null,when);
  assert.equal(r.officialCalendarStatus,"UNAVAILABLE");
  assert.equal(r.providerEventsStatus,"UNAVAILABLE");
  assert.deepEqual(r.events,[]);
  assert.equal(r.orderAction,"WAIT");
  assert.ok(!JSON.stringify(r).includes("81%"));
});
test("authenticated API and Gold/mobile workspaces use multi-news hub, Core CPI optional",()=>{
  const api=read("../src/app/api/macro/gold-high-impact/route.ts");
  const ui=read("../src/components/gold-high-impact-news-analyzer-panel.tsx");
  const old=read("../src/components/gold-core-cpi-news-lens-panel.tsx");
  const mobile=read("../src/components/mobile-cloud-research-panels.tsx");
  const newsPage=read("../src/app/workspace/gold/news/page.tsx");
  assert.match(api,/db\.auth\.getUser\(\)/);
  assert.match(api,/process\.env\.EODHD_API_TOKEN/);
  assert.match(api,/fetchOfficialUsCalendar/);
  assert.match(api,/verifiedActualRelease:false/);
  assert.match(api,/tradeReady:false,automaticOrders:false/);
  assert.match(ui,/NEWS ANALYZER · ALL HIGH IMPACT/);
  assert.match(ui,/Simulasi manual \(bukan data rilis\)/);
  assert.match(ui,/Keputusan entry:/);
  assert.match(old,/GoldHighImpactNewsAnalyzerPanel/);
  assert.doesNotMatch(old,/LegacyCoreCpiDetailPanel|showCoreCpi/);
  assert.match(mobile,/News High Impact XAUUSD/);
  assert.match(newsPage,/GoldHighImpactNewsAnalyzerPanel/);
  assert.doesNotMatch(api,/orderSend|placeOrder|NEXT_PUBLIC_EODHD|service_role/);
});


test("December CPI/PPI releases remain selectable after 24 hours and attach only matching official BLS month",()=>{
  const now=new Date("2026-12-25T00:20:00Z");
  const cpi=event("CPI","Consumer Price Index for November 2026",
    "2026-12-10T13:30:00.000Z");
  const ppi=event("PPI","Producer Price Index for November 2026",
    "2026-12-15T13:30:00.000Z");
  const official={...officialBase,events:[cpi,ppi]};
  const published=[{
    version:"BLS_PUBLISHED_SERIES_V1",status:"PARTIAL",period:"2026-11",
    retrievedAtUTC:now.toISOString(),disclaimer:"BLS current revised index",
    items:[
      {metric:"HEADLINE_CPI_MOM",label:"CPI headline m/m",period:"2026-11",
        value:-0.1,unit:"% m/m, seasonally adjusted",seriesId:"CUSR0000SA0",
        method:"SEASONALLY_ADJUSTED_INDEX_MONTHLY_CHANGE"},
      {metric:"HEADLINE_PPI_MOM",label:"PPI final demand m/m",period:"2026-11",
        value:-0.2,unit:"% m/m, seasonally adjusted",seriesId:"WPSFD4",
        method:"SEASONALLY_ADJUSTED_INDEX_MONTHLY_CHANGE"},
    ],
  }];
  const hub=buildGoldHighImpactNewsHub(official,null,now,published);
  assert.deepEqual(hub.events.map(x=>x.kind),["CPI","PPI"]);
  assert.equal(hub.events[0].officialPublished.value,-0.1);
  assert.equal(hub.events[1].officialPublished.value,-0.2);
  assert.equal(hub.events[0].officialPublished.period,"2026-11");
  assert.equal(hub.events[0].estimate,null);
  assert.equal(hub.events[0].direction,"WAIT");
  assert.equal(hub.orderAction,"WAIT");
  assert.equal(hub.blsPublishedStatus,"PARTIAL");
});
test("not-yet-published and wrong-period CPI/PPI records never leak actual or imply BUY",()=>{
  const now=new Date("2026-12-25T00:20:00Z");
  const future=event("CPI","Consumer Price Index for December 2026",
    "2027-01-13T13:30:00.000Z");
  const previous=event("PPI","Producer Price Index for November 2026",
    "2026-12-15T13:30:00.000Z");
  const wrong=[{version:"BLS_PUBLISHED_SERIES_V1",status:"AVAILABLE",
    period:"2026-10",retrievedAtUTC:now.toISOString(),disclaimer:"x",
    items:[{metric:"HEADLINE_PPI_MOM",label:"PPI",period:"2026-10",
      value:0.4,unit:"%",seriesId:"WPSFD4",
      method:"SEASONALLY_ADJUSTED_INDEX_MONTHLY_CHANGE"}]}];
  const out=buildGoldHighImpactNewsHub(
    {...officialBase,events:[previous,future]},null,now,wrong);
  assert.equal(out.events.length,2);
  assert.ok(out.events.every(x=>x.officialPublished===null));
  assert.ok(out.events.every(x=>x.actual===null));
});
test("news UI keeps CPI/PPI visible as explicit quick cards and shows source-specific actual data",()=>{
  const ui=read("../src/components/gold-high-impact-news-analyzer-panel.tsx");
  const api=read("../src/app/api/macro/gold-high-impact/route.ts");
  const calendar=read("../src/lib/us-official-macro.ts");
  assert.match(ui,/Riwayat rilis/);
  assert.match(ui,/selectGoldNewsEvents/);
  assert.doesNotMatch(ui,/Pilihan cepat CPI PPI/);
  assert.match(ui,/officialPublished/);
  assert.match(ui,/BIAS BUY Gold/);
  assert.match(ui,/BIAS SELL Gold/);
  assert.match(api,/getOfficialBlsPublishedData/);
  assert.match(api,/parseOfficialBlsReferenceMonth/);
  assert.match(calendar,/60\*86400_000/);
});
