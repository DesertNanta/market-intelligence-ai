import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evaluateGoldEntryPulse,evaluateIdxEntryPulse}
  from "../src/lib/market-entry-pulse.ts";

const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const now=new Date("2026-12-15T09:00:00.000Z");
const quoteAt="2026-12-15T08:59:00.000Z";
const gold={
  ok:true,mode:"EODHD_DELAYED_INDICATIVE",entryReady:false,
  quote:{last:3772,asOf:quoteAt},
  plan:{decision:"SELL",status:"INDICATIVE_ONLY",
    orderType:"SELL_LIMIT",priceAsOf:quoteAt,
    lastCompletedH1:"2026-12-15T08:00:00.000Z",
    expiresAt:"2026-12-15T09:01:00.000Z",
    entry:3781,stopLoss:3786,takeProfit1:3768,takeProfit2:3757,
    reasons:["EMA retest"]},
  macro:{status:"AVAILABLE",risk:"MONITOR"},
};
const news={ok:true,data:{officialCalendarStatus:"AVAILABLE",
  checkedAtUTC:"2026-12-15T08:59:00.000Z",
  officialSourceHealth:{bls:"AVAILABLE",fed:"AVAILABLE",
    bea:"AVAILABLE",census:"AVAILABLE"},events:[]}};
const stock={version:"IDX_AUTODISCOVERY_V2",
  generatedAt:"2026-12-15T08:59:00.000Z",errors:[],
  topBuys:[{symbol:"BBCA",eligibleBuy:true,
    estimated20DayTurnoverIdr:12e9,score:80,
    fundamentals:{status:"PASS"},
    summary:{decision:"BUY",close:9000,
      entry:9200,stopLoss:8750,takeProfit1:9700,
      lastTradingDate:"2026-12-15",staleByCalendarDays:false,
      recentQuality:"NO_FLAGS"}}],
};
test("validated conditional Gold SELL LIMIT is WATCH, never executable and expires",()=>{
  const p=evaluateGoldEntryPulse(gold,news,now);
  assert.equal(p.status,"WATCH_SELL");
  assert.equal(p.entry,3781);
  assert.equal(p.stopLoss,3786);
  assert.equal(p.takeProfit1,3768);
  assert.equal(p.reference,3772);
  assert.equal(p.entryReady,false);
  assert.equal(p.automaticOrders,false);
  assert.equal(p.validUntil,"2026-12-15T09:01:00.000Z");
  assert.equal(evaluateGoldEntryPulse(gold,news,
    new Date("2026-12-15T09:02:00Z")).status,"WAIT");
});
test("partial official calendar or nearby unsourced event blocks Gold despite technical setup",()=>{
  assert.equal(evaluateGoldEntryPulse(gold,{...news,data:{
    ...news.data,officialCalendarStatus:"PARTIAL"}},now).status,"WAIT");
  assert.equal(evaluateGoldEntryPulse(gold,{...news,data:{
    ...news.data,officialSourceHealth:{...news.data.officialSourceHealth,
      census:"UNVERIFIED"}}},now).status,"WAIT");
  const nearby={...news,data:{...news.data,events:[{
    kind:"ISM_SERVICES",officialScheduleVerified:false,
    releaseAtUTC:"2026-12-15T09:15:00Z",allDayEastern:false,
  }]}};
  assert.equal(evaluateGoldEntryPulse(gold,nearby,now).status,"WAIT");
  assert.equal(evaluateGoldEntryPulse(gold,{ok:false},now).entry,null);
});
test("Gold refuses quote mismatch, expired plan, invalid SELL LIMIT and unknown H1",()=>{
  assert.equal(evaluateGoldEntryPulse({...gold,quote:{...gold.quote,
    asOf:"2026-12-15T08:50:00Z"}},news,now).status,"WAIT");
  assert.equal(evaluateGoldEntryPulse({...gold,plan:{...gold.plan,
    entry:3760}},news,now).status,"WAIT");
  assert.equal(evaluateGoldEntryPulse({...gold,macro:{
    status:"UNAVAILABLE",risk:"UNKNOWN"}},news,now).status,"WAIT");
  assert.equal(evaluateGoldEntryPulse({...gold,plan:{...gold.plan,
    lastCompletedH1:"2026-12-14T18:00:00Z"}},news,now).status,"WAIT");
  assert.equal(evaluateGoldEntryPulse({...gold,
    mode:"MANUAL_QUOTE_UNVERIFIED"},news,now).status,"WAIT");
});
test("qualified BEI discovery emits WATCH BUY EOD but not direct broker entry",()=>{
  const p=evaluateIdxEntryPulse(stock,now);
  assert.equal(p.status,"WATCH_BUY");
  assert.equal(p.symbol,"BBCA.JK");
  assert.equal(p.entry,9200);
  assert.equal(p.stopLoss,8750);
  assert.equal(p.takeProfit1,9700);
  assert.equal(p.score,80);
  assert.equal(p.entryReady,false);
  assert.equal(p.automaticOrders,false);
  assert.ok(Date.parse(p.validUntil)>now.getTime());
});
test("IDX fails closed on incomplete provider, bad fundamentals, old EOD and bogus levels",()=>{
  assert.equal(evaluateIdxEntryPulse({...stock,errors:[{code:"PROVIDER_QUOTA"}]},now).status,"WAIT");
  assert.equal(evaluateIdxEntryPulse({...stock,topBuys:[{
    ...stock.topBuys[0],fundamentals:{status:"UNAVAILABLE"}}]},now).status,"WAIT");
  assert.equal(evaluateIdxEntryPulse({...stock,topBuys:[{
    ...stock.topBuys[0],summary:{...stock.topBuys[0].summary,
      entry:8400}}]},now).status,"WAIT");
  assert.equal(evaluateIdxEntryPulse({...stock,
    generatedAt:"2026-12-15T06:00:00Z"},now).status,"WAIT");
  assert.equal(evaluateIdxEntryPulse({...stock,topBuys:[{
    ...stock.topBuys[0],summary:{...stock.topBuys[0].summary,
      lastTradingDate:"2026-12-01"}}]},now).status,"WAIT");
});
test("valid bounded cloud daily result has separate expiry",()=>{
  const item={symbol:"BBCA",name:"Bank",close:9000,entry:9200,
    stopLoss:8750,takeProfit1:9700,date:"2026-12-15",score:75};
  const daily={status:"READY",generatedAt:"2026-12-15T08:50:00Z",
    topCandidates:[item]};
  const p=evaluateIdxEntryPulse(daily,now,"DAILY");
  assert.equal(p.status,"WATCH_BUY");
  assert.equal(p.symbol,"BBCA.JK");
  assert.equal(evaluateIdxEntryPulse({...daily,status:"NOT_RUN"},
    now,"DAILY").status,"WAIT");
});
test("mobile landing has one compact auto analysis and one consolidated news entry",()=>{
  const mobile=read("../src/app/workspace/mobile/page.tsx");
  const ui=read("../src/components/mobile-cloud-research-panels.tsx");
  const pulse=read("../src/components/market-entry-pulse-panel.tsx");
  const core=read("../src/components/gold-core-cpi-news-lens-panel.tsx");
  const newsPage=read("../src/app/workspace/gold/news/page.tsx");
  assert.match(mobile,/MarketEntryPulsePanel/);
  assert.match(mobile,/MobileCloudUtilitiesPanels/);
  assert.doesNotMatch(mobile,/<CloudGoldWatchesPanel\/\>|<CloudGoldMomentumPanel\/\>/);
  assert.match(ui,/type Section="NEWS"\|"GOLD"\|"IDX"/);
  assert.match(ui,/GoldHighImpactNewsAnalyzerPanel/);
  assert.match(ui,/showCalendar&&<div/);
  assert.doesNotMatch(ui,/active==="ANALYZER"/);
  assert.match(core,/return <GoldHighImpactNewsAnalyzerPanel\/>/);
  assert.doesNotMatch(core,/LegacyCoreCpiDetailPanel|NEWS ANALYZER · CORE CPI/);
  assert.match(newsPage,/<GoldHighImpactNewsAnalyzerPanel\s*\/>/);
  assert.doesNotMatch(newsPage,/NewsScenarioLab|GoldCoreCpiNewsLensPanel/);
  assert.match(pulse,/\/api\/market\/gold\/retest/);
  assert.match(pulse,/\/api\/macro\/gold-high-impact/);
  assert.match(pulse,/\/api\/market\/discover/);
  assert.match(pulse,/\/api\/cloud\/idx\/daily/);
  assert.match(pulse,/clock>=Date\.parse\(p\.validUntil\)/);
  assert.doesNotMatch(pulse,/placeOrder|orderSend|service_role/);
});

test("automatic IDX home checks never trigger a new EODHD screener on cache miss",()=>{
  const pulse=read("../src/components/market-entry-pulse-panel.tsx");
  const api=read("../src/app/api/market/discover/route.ts");
  const stock=read("../src/app/workspace/stock/page.tsx");
  const desk=read("../src/app/workspace/desk/page.tsx");
  const launcher=read("../src/components/idx-screener-launcher.tsx");
  assert.match(pulse,/\/api\/market\/discover\?mode=cache/);
  assert.doesNotMatch(pulse,/readJson\("\/api\/market\/discover",/);
  const cacheMiss=api.indexOf("if(cachedOnly)return json");
  const expensive=api.indexOf("await discoverIdxUniverse()");
  assert.ok(cacheMiss>0&&expensive>cacheMiss);
  assert.match(api,/SCAN_NOT_RUN/);
  assert.doesNotMatch(stock,/<AutomaticBuyDiscovery\s*\/>/);
  assert.doesNotMatch(desk,/<AutomaticBuyDiscovery\s*\/>/);
  assert.match(launcher,/active&&<div/);
  assert.match(launcher,/AutomaticBuyDiscovery/);
});
test("single ticker search is not suppressed while another stock analysis is pending",()=>{
  const lookup=read("../src/components/automatic-stock-lookup.tsx");
  assert.match(lookup,/currentRequest\.current\?\.abort\(\)/);
  assert.match(lookup,/requestId\.current!==sequence/);
  assert.doesNotMatch(lookup,/isBusy\.current/);
  assert.match(lookup,/PROVIDER_QUOTA/);
});
