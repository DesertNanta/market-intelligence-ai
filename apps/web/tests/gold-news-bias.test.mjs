import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {assessGoldNewsBias} from "../src/lib/gold-news-bias.ts";

const release="2026-12-15T13:30:00.000Z";
const event=(kind="CPI",atUTC=release)=>({
  id:"BLS:"+kind+":"+atUTC,kind,
  label:kind==="CPI"?"Consumer Price Index":
    kind==="NFP"?"Employment Situation":
    kind==="FOMC"?"FOMC meeting":"Producer Price Index",
  atUTC,actual:null,estimate:null,previous:null,period:null,country:"US",
  priority:"HIGH_CATEGORY_HEURISTIC",
});
const calendar=(asOf, events=[event()],change={})=>({
  source:"OFFICIAL_BLS_FED",status:"AVAILABLE",
  fetchedAtUTC:new Date(asOf-30_000).toISOString(),
  fromUTC:new Date(asOf-86400_000).toISOString(),
  throughUTC:new Date(asOf+14*86400_000).toISOString(),
  events,reason:null,
  supplementaryCoverage:{bea:"AVAILABLE",census:"AVAILABLE"},...change,
});
const market={
  quoteLive:true,h4Trend:"BULLISH",h1Trend:"BULLISH",
  m5Bars:null,spread:.30,
};
const at=v=>new Date(release).valueOf()+v*60_000;
test("fresh pre-news aligned HFM trend returns weak preliminary bias, not actual-surprise prediction",()=>{
  const t=at(-100);
  const result=assessGoldNewsBias(calendar(t),market,new Date(t));
  assert.equal(result.direction,"BUY");
  assert.equal(result.stage,"PRE_NEWS");
  assert.equal(result.basis,"BROKER_TREND");
  assert.equal(result.confidence,"LOW");
  assert.match(result.reason,/BUKAN prediksi/);
  assert.equal(result.tradeReady,false);
  assert.equal(result.automaticOrders,false);
  assert.match(result.conditions.sell,/Inflasi/);
  const sell=assessGoldNewsBias(calendar(t),{
    ...market,h1Trend:"BEARISH",h4Trend:"BEARISH",
  },new Date(t));
  assert.equal(sell.direction,"SELL");
});
test("news missing, stale/partial calendar and offline quotes cannot produce BUY or SELL",()=>{
  const t=at(-100);
  assert.equal(assessGoldNewsBias(null,market,new Date(t)).direction,"WAIT");
  assert.equal(assessGoldNewsBias(calendar(t),{...market,quoteLive:false},new Date(t)).direction,"WAIT");
  assert.equal(assessGoldNewsBias(calendar(t),{...market,h1Trend:"BEARISH"},new Date(t)).direction,"WAIT");
  assert.equal(assessGoldNewsBias(calendar(t),market,new Date(t+40*60_000)).direction,"WAIT");
  assert.equal(assessGoldNewsBias(calendar(t,[event()],{
    supplementaryCoverage:{bea:"UNVERIFIED",census:"AVAILABLE"},
  }),market,new Date(t)).direction,"WAIT");
  assert.equal(assessGoldNewsBias(calendar(t,[event()],{
    source:"EODHD_ECONOMIC_EVENTS",
  }),market,new Date(t)).direction,"WAIT");
});
test("blackout always means WAIT even with bullish HFM and a seemingly strong reaction",()=>{
  for(const minutes of [-30,-10,0,10,44]){
    const t=at(minutes);
    const result=assessGoldNewsBias(calendar(t),market,new Date(t));
    assert.equal(result.direction,"WAIT",String(minutes));
    assert.equal(result.stage,"BLACKOUT");
    assert.equal(result.tradeReady,false);
  }
});
test("FOMC date-only calendar never claims precise release time or BUY/SELL",()=>{
  const t=Date.parse("2026-12-09T14:00:00Z");
  const fomc={...event("FOMC","2026-12-09T05:00:00.000Z"),
    allDayEastern:true};
  const result=assessGoldNewsBias(calendar(t,[fomc]),market,new Date(t));
  assert.equal(result.direction,"WAIT");
  assert.equal(result.stage,"BLACKOUT");
  assert.match(result.conditions.buy,/dovish/);
  assert.match(result.conditions.sell,/hawkish/);
});
test("post-news cannot infer direction from old data, no M5 bars, or conflicting trend",()=>{
  const t=at(70);
  const a=assessGoldNewsBias(calendar(t),market,new Date(t));
  assert.equal(a.direction,"WAIT");
  assert.equal(a.stage,"POST_NEWS");
  assert.equal(a.basis,"NONE");
});
function barsForReaction(){
  const ms=Date.parse(release),bars=[];
  // 30 closed M5 bars immediately before CPI, stable baseline ATR ~1.
  for(let i=-30;i<0;i++){
    const time=new Date(ms+i*300_000).toISOString();
    bars.push({time,open:3700,close:3700,high:3700.6,low:3699.4,
      tickVolume:50});
  }
  for(let i=0;i<12;i++){
    const open=3700+i*.85;
    bars.push({time:new Date(ms+i*300_000).toISOString(),
      open,close:open+.75,high:open+1.1,low:open-.25,tickVolume:95});
  }
  return bars;
}
test("post-event observed closed M5 bullish reaction can return weak BUY research bias",()=>{
  const t=at(70),m5Bars=barsForReaction();
  const b=assessGoldNewsBias(calendar(t),{...market,m5Bars},new Date(t));
  assert.equal(b.direction,"BUY");
  assert.equal(b.basis,"CLOSED_M5_REACTION");
  assert.match(b.reason,/BUKAN kesimpulan aktual vs konsensus/);
  assert.equal(b.tradeReady,false);
  const divergence=assessGoldNewsBias(calendar(t),{
    ...market,m5Bars,h1Trend:"BEARISH",
  },new Date(t));
  assert.equal(divergence.direction,"WAIT");
  const reversed=barsForReaction().map(b=>({...b,
    open:7400-b.open,close:7400-b.close,
    high:7400-b.low,low:7400-b.high,
  }));
  const s=assessGoldNewsBias(calendar(t),{...market,
    h1Trend:"BEARISH",h4Trend:"BEARISH",m5Bars:reversed,
  },new Date(t));
  assert.equal(s.direction,"SELL");
});
test("news panel remains accessible below simple desk under collapsed details; no order API",()=>{
  const gold=readFileSync(new URL("../src/components/hfm-mt5-readonly-panel.tsx",import.meta.url),"utf8");
  const panel=readFileSync(new URL("../src/components/gold-news-bias-panel.tsx",import.meta.url),"utf8");
  const lib=readFileSync(new URL("../src/lib/gold-news-bias.ts",import.meta.url),"utf8");
  assert.match(gold,/<GoldNewsBiasPanel calendar=\{newsCalendar\}/);
  assert.ok(gold.indexOf("<GoldDailyDeskPanel")<gold.indexOf("<GoldNewsBiasPanel"));
  assert.ok(gold.indexOf('aria-label="Fundamental Gold lanjutan"')<
    gold.indexOf("<GoldNewsBiasPanel"));
  assert.match(gold,/Analisis berita lanjutan/);
  assert.match(gold,/newsClear=\{newsGuard\.status==="NO_BLACKOUT_DETECTED"\}/);
  assert.match(panel,/Skenario BUY/);
  assert.match(panel,/Skenario SELL/);
  assert.match(panel,/Bias riset, bukan sinyal entry/);
  assert.match(lib,/tradeReady:false;automaticOrders:false/);
  assert.doesNotMatch(lib,/sendOrder|orderSend|placeOrder|BUY_NOW/);
});
