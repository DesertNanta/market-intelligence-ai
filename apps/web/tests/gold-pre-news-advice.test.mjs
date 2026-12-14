import test from "node:test";
import assert from "node:assert/strict";
import {recommendGoldBeforeNews} from "../src/lib/gold-pre-news-advice.ts";
import {readFileSync} from "node:fs";
const release="2026-12-15T13:30:00Z";
const e=(kind="PPI",atUTC=release,allDayEastern=false)=>({
  id:"test",kind,label:kind==="PPI"?"Producer Price Index":"FOMC meeting",
  atUTC,allDayEastern:allDayEastern?true:undefined,
  actual:null,estimate:null,previous:null,period:null,country:"US",
  priority:"HIGH_CATEGORY_HEURISTIC",
});
const o=(bias="SELL",event=e(),extra={})=>({
  bias,confidence:bias==="WAIT"?"NOT_ESTIMATED":"LOW",
  event,reason:"Yield US naik dan EUR/USD melemah (data resmi harian).",
  signals:{yield2yBps:3,yield10yBps:4,real10yBps:2,eurUsdPct:-.3},
  sourceVerified:bias!=="WAIT",newsBlackout:false,entry:"WAIT",
  forecastActualVerified:false,tradeReady:false,...extra,
});
test("independent fundamental SELL or BUY advice is generated ahead of news release",()=>{
  const t=new Date("2026-12-14T06:00:00Z");
  for(const side of ["BUY","SELL"]){
    const r=recommendGoldBeforeNews(o(side),t);
    assert.equal(r.direction,side);
    assert.equal(r.heading,side+" BIAS · PRA-NEWS");
    assert.equal(r.phase,"PRE_RELEASE");
    assert.equal(r.orderAction,"WAIT");
    assert.equal(r.tradeReady,false);
    assert.ok(r.countdownMinutes>1000);
    assert.match(r.recommendation,new RegExp(side));
    assert.equal(r.reviewAtUTC,"2026-12-15T14:15:00.000Z");
  }
});
test("no data, no event and conflicting sources do not fabricate directional recommendation",()=>{
  const t=new Date("2026-12-14T06:00:00Z");
  assert.equal(recommendGoldBeforeNews(o("WAIT"),t).direction,"WAIT");
  assert.equal(recommendGoldBeforeNews(o("SELL",e(),{
    sourceVerified:false,
  }),t).direction,"WAIT");
  const empty=recommendGoldBeforeNews(o("WAIT",null),t);
  assert.equal(empty.phase,"NO_EVENT");
  assert.equal(empty.direction,"WAIT");
});
test("PPI blackout keeps contextual bias visible but never authorizes news entry",()=>{
  const t=new Date("2026-12-15T13:10:00Z");
  const r=recommendGoldBeforeNews(o("SELL",e(),{newsBlackout:true}),t);
  assert.equal(r.phase,"BLACKOUT");
  assert.equal(r.direction,"SELL");
  assert.equal(r.orderAction,"WAIT");
  assert.match(r.reason,/ENTRY WAIT/);
});
test("once release time passes pre-news bias is always retired pending actual release",()=>{
  const r=recommendGoldBeforeNews(o("SELL"),new Date("2026-12-15T13:31:00Z"));
  assert.equal(r.phase,"POST_RELEASE");
  assert.equal(r.direction,"WAIT");
  assert.equal(r.orderAction,"WAIT");
  assert.match(r.recommendation,/angka aktual/);
});
test("FOMC date only never claims statement time or review clock",()=>{
  const event=e("FOMC","2026-12-16T17:00:00Z",true);
  const before=recommendGoldBeforeNews(o("SELL",event),
    new Date("2026-12-14T06:00:00Z"));
  assert.equal(before.phase,"DATE_ONLY");
  assert.equal(before.reviewAtUTC,null);
  const day=recommendGoldBeforeNews(o("SELL",event),
    new Date("2026-12-16T17:00:00Z"));
  assert.equal(day.phase,"BLACKOUT");
  assert.equal(day.orderAction,"WAIT");
});
test("event-specific scenarios use NFP wages, inflation core, and FOMC policy",()=>{
  const t=new Date("2026-12-14T06:00:00Z");
  const n=recommendGoldBeforeNews(o("WAIT",e("NFP")),t);
  assert.match(n.scenarioBuy,/Payroll dan upah/);
  const f=recommendGoldBeforeNews(o("WAIT",e("FOMC","2026-12-16T17:00:00Z",true)),t);
  assert.match(f.scenarioSell,/dot plot/);
  const c=recommendGoldBeforeNews(o("WAIT",e("CPI")),t);
  assert.match(c.scenarioBuy,/inflasi inti/);
});
test("Gold front-end displays a pre-news recommendation without order route",()=>{
  const s=readFileSync(new URL("../src/components/gold-fundamental-outlook-panel.tsx",import.meta.url),"utf8");
  assert.match(s,/recommendGoldBeforeNews\(result,/);
  assert.match(s,/SARAN SEBELUM NEWS/);
  assert.match(s,/Entry: WAIT/);
  assert.match(s,/advice\.scenarioBuy/);
  assert.match(s,/advice\.scenarioSell/);
  assert.doesNotMatch(s,/orderSend|placeOrder|sendOrder/);
});
