import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  classifyNewsMetric,parseEodhdCpiObservations,buildCoreCpiNewsLens,
} from "../src/lib/gold-core-cpi-lens.ts";
const stamp="2026-12-16T13:30:00.000Z";
const raw=[
 {type:"Core CPI m/m",comparison:"mom",date:"2026-12-16 13:30:00",
   country:"US",period:"Nov",previous:0.3,estimate:0.2,actual:null},
 {type:"PPI m/m",comparison:"mom",date:"2026-12-11 13:30:00",
   country:"US",period:"Nov",previous:1.4,estimate:0.3,actual:0.3},
 {type:"Core PCE m/m",comparison:"mom",date:"2026-11-26 13:30:00",
   country:"US",period:"Oct",previous:0.3,estimate:0.3,actual:0.3},
 {type:"CPI y/y",comparison:"yoy",date:"2026-11-13 13:30:00",
   country:"US",period:"Oct",previous:3.7,estimate:3.7,actual:3.7},
];
const calendar={source:"OFFICIAL_BLS_FED",status:"AVAILABLE",
  fetchedAtUTC:"2026-12-14T12:00:00Z",
  fromUTC:"2026-12-13T12:00:00Z",
  throughUTC:"2026-12-28T12:00:00Z",
  events:[{kind:"CPI",atUTC:stamp}]};
const parsed=(now="2026-12-14T12:00:00Z")=>
  parseEodhdCpiObservations(raw,new Date(now));
test("classifies ONLY monthly core CPI and supporting PPI/PCE, no y/y confusion",()=>{
  assert.equal(classifyNewsMetric("Core CPI m/m","mom"),"CORE_CPI_MOM");
  assert.equal(classifyNewsMetric("Core Inflation Rate MoM","mom"),"CORE_CPI_MOM");
  assert.equal(classifyNewsMetric("Core CPI y/y","yoy"),null);
  assert.equal(classifyNewsMetric("Inflation Rate YoY","yoy"),"CPI_YOY");
  assert.equal(classifyNewsMetric("PPI m/m","mom"),"PPI_MOM");
  assert.equal(classifyNewsMetric("Core PCE m/m","mom"),"CORE_PCE_MOM");
  assert.equal(classifyNewsMetric("Headline CPI m/m","mom"),null);
  assert.equal(classifyNewsMetric("Core CPI",""),null);
});
test("requires EODHD US provenance, release clock, and non-fabricated missing actual",()=>{
  const rows=parsed();assert.equal(rows.length,4);
  assert.equal(rows.find(x=>x.metric==="CORE_CPI_MOM")?.actual,null);
  assert.equal(rows.find(x=>x.metric==="CORE_CPI_MOM")?.estimate,0.2);
  assert.equal(parseEodhdCpiObservations([...raw,
    {...raw[0],country:"DE"},{...raw[0],date:"not-a-date"}],
    new Date("2026-12-14T12:00:00Z")).length,4);
  assert.throws(()=>parseEodhdCpiObservations({},new Date()),/Invalid/);
});
test("pre-news video-style disinflation context remains conditional",()=>{
  const l=buildCoreCpiNewsLens(parsed(),calendar,new Date("2026-12-14T12:00:00Z"));
  assert.equal(l.phase,"PRE_RELEASE",JSON.stringify(l));
  assert.equal(l.context,"DISINFLATION_EXPECTED");
  assert.equal(l.event?.previous,.3);
  assert.equal(l.event?.estimate,.2);
  assert.equal(l.supports.length,3);
  assert.equal(l.direction,"WAIT");
  assert.equal(l.confidence,null);
  assert.equal(l.orderAction,"WAIT");
  assert.equal(l.tradeReady,false);
});
test("official calendar mismatch blocks even provider-reported forecast/actual",()=>{
  const l=buildCoreCpiNewsLens(parsed(),
    {...calendar,events:[]},new Date("2026-12-14T12:00:00Z"));
  assert.equal(l.phase,"SCHEDULE_UNVERIFIED");
  assert.equal(l.direction,"WAIT");
});
test("strict 30-min before and +45-min after blackout",()=>{
  for(const time of ["2026-12-16T13:15:00Z","2026-12-16T13:31:00Z"]){
    const obs=parsed().map(o=>o.metric==="CORE_CPI_MOM"?{...o,actual:.1}:o);
    const l=buildCoreCpiNewsLens(obs,calendar,new Date(time));
    assert.equal(l.phase,"BLACKOUT");
    assert.equal(l.direction,"WAIT");
  }
});
test("video hypothesis actual below forecast yields price pressure, NEVER order",()=>{
  const obs=parsed().map(o=>o.metric==="CORE_CPI_MOM"?{...o,actual:.1}:o);
  const l=buildCoreCpiNewsLens(obs,calendar,new Date("2026-12-16T14:16:00Z"));
  assert.equal(l.phase,"POST_RELEASE");
  assert.equal(l.direction,"GOLD_UP_PRESSURE");
  assert.equal(l.deltaActualForecast,-.1);
  assert.equal(l.entry,null);
  assert.equal(l.orderAction,"WAIT");
});
test("actual above forecast yields down pressure, never SELL NOW",()=>{
  const obs=parsed().map(o=>o.metric==="CORE_CPI_MOM"?{...o,actual:.3}:o);
  const l=buildCoreCpiNewsLens(obs,calendar,new Date("2026-12-16T14:16:00Z"));
  assert.equal(l.direction,"GOLD_DOWN_PRESSURE");
  assert.equal(l.tradeReady,false);
});
test("exactly equal to forecast is neutral, not automatic SELL as video states",()=>{
  const obs=parsed().map(o=>o.metric==="CORE_CPI_MOM"?{...o,actual:.2}:o);
  const l=buildCoreCpiNewsLens(obs,calendar,new Date("2026-12-16T14:16:00Z"));
  assert.equal(l.direction,"NEUTRAL");
  assert.equal(l.deltaActualForecast,0);
  assert.equal(l.orderAction,"WAIT");
});
test("missing numbers and provider do not create a fake 81 percent signal",()=>{
  const zero=buildCoreCpiNewsLens([],calendar,new Date("2026-12-14T12:00:00Z"));
  assert.equal(zero.phase,"SCHEDULE_ONLY");
  assert.equal(zero.event?.source,"OFFICIAL_BLS_SCHEDULE");
  assert.equal(zero.event?.estimate,null);
  assert.equal(zero.event?.actual,null);
  assert.equal(zero.orderAction,"WAIT");
  const l=buildCoreCpiNewsLens(parsed(),calendar,new Date("2026-12-16T14:16:00Z"));
  assert.equal(l.direction,"WAIT");
  assert.equal(l.deltaActualForecast,null);
  assert.equal(l.confidence,null);
});
test("free official BLS schedule still drives countdown with no EODHD entitlement",()=>{
  const d=buildCoreCpiNewsLens([],calendar,new Date("2026-12-16T13:14:00Z"),
    "Economic Events tier unavailable");
  assert.equal(d.phase,"BLACKOUT");
  assert.equal(d.minutesToRelease,16);
  assert.equal(d.officialScheduleMatched,true);
  assert.equal(d.direction,"WAIT");
  assert.equal(d.event?.estimate,null);
  assert.equal(d.event?.source,"OFFICIAL_BLS_SCHEDULE");
});
test("right after release, do not jump prematurely to next month's CPI",()=>{
  const rows=parsed().concat([{
    metric:"CORE_CPI_MOM",title:"Core CPI m/m",
    period:"Dec",releaseAtUTC:"2027-01-14T13:30:00.000Z",
    estimate:.2,previous:.1,actual:null,source:"EODHD_ECONOMIC_EVENTS",
  }]);
  const d=buildCoreCpiNewsLens(rows,calendar,
    new Date("2026-12-16T14:16:00Z"));
  assert.equal(d.event?.releaseAtUTC,stamp);
});
test("authenticated API and mobile + Gold views wired, no order or token leaks",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const route=read("../src/app/api/macro/core-cpi-lens/route.ts");
 const ui=read("../src/components/gold-high-impact-news-analyzer-panel.tsx");
 const phone=read("../src/app/workspace/mobile/page.tsx");
 const mobilePanels=read("../src/components/mobile-cloud-research-panels.tsx");
 const gold=read("../src/components/gold-news-bias-panel.tsx");
 const provider=read("../src/lib/gold-core-cpi-provider.ts");
 assert.match(route,/db\.auth\.getUser\(\)/);
 assert.match(route,/AUTH_REQUIRED/);
 assert.match(provider,/process\.env\.EODHD_API_TOKEN/);
 assert.match(provider,/eodhd\.com\/api\/economic-events/);
 assert.match(ui,/Simulasi manual \(bukan data rilis\)/);
 assert.match(ui,/Keputusan entry:/);
 assert.match(phone,/MobileCloudResearchPanels/);
 assert.match(mobilePanels,/GoldHighImpactNewsAnalyzerPanel/);
 assert.match(gold,/GoldCoreCpiNewsLensPanel/); // compatibility alias remains in Gold detail views
 assert.doesNotMatch(route,/orderSend|placeOrder|position_open|NEXT_PUBLIC_EODHD/);
 assert.doesNotMatch(ui,/81% DOVISH|profit guaranteed|Trade Now/);
});
