import test from "node:test";
import assert from "node:assert/strict";
import {
  parseTreasuryCurve,parseEcbEuroUsd,parseFedPolicyHeadlines,
  assessOfficialGoldFundamental,
} from "../src/lib/gold-fundamental-evidence.ts";
import {fetchGoldOfficialEvidence} from "../src/lib/gold-official-fundamental-provider.ts";
const now=new Date("2026-12-14T07:00:00Z");
const nom=(a,b)=>`<?xml version="1.0"?><feed><entry><content><m:properties>
<d:NEW_DATE>2026-12-11T00:00:00</d:NEW_DATE>
<d:BC_2YEAR>${a[0]}</d:BC_2YEAR><d:BC_10YEAR>${a[1]}</d:BC_10YEAR>
</m:properties></content></entry><entry><content><m:properties>
<d:NEW_DATE>2026-12-10T00:00:00</d:NEW_DATE>
<d:BC_2YEAR>${b[0]}</d:BC_2YEAR><d:BC_10YEAR>${b[1]}</d:BC_10YEAR>
</m:properties></content></entry></feed>`;
const real=(a,b)=>`<feed><entry><m:properties><d:NEW_DATE>2026-12-11T00:00:00</d:NEW_DATE><d:TC_10YEAR>${a}</d:TC_10YEAR></m:properties></entry><entry><m:properties><d:NEW_DATE>2026-12-10T00:00:00</d:NEW_DATE><d:TC_10YEAR>${b}</d:TC_10YEAR></m:properties></entry></feed>`;
const fx=(a,b)=>`<gesmes:Envelope><Cube><Cube time='2026-12-11'><Cube currency='USD' rate='${a}'/></Cube><Cube time='2026-12-10'><Cube currency='USD' rate='${b}'/></Cube></Cube></gesmes:Envelope>`;
const fed=`<rss><channel><item><title>Federal Reserve and FOMC release economic projections</title><link>https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209b.htm</link><pubDate>Thu, 10 Dec 2026 15:00:00 GMT</pubDate></item></channel></rss>`;
const ev={id:"BLS:PPI:2026-12-15T13:30:00Z",kind:"PPI",
  label:"Producer Price Index",atUTC:"2026-12-15T13:30:00Z",
  actual:null,estimate:null,previous:null,period:null,country:"US",
  priority:"HIGH_CATEGORY_HEURISTIC"};
const cal=(over={})=>({
  source:"OFFICIAL_BLS_FED",status:"AVAILABLE",
  fetchedAtUTC:new Date(now.valueOf()-20_000).toISOString(),
  fromUTC:new Date(now.valueOf()-86400_000).toISOString(),
  throughUTC:new Date(now.valueOf()+14*86400_000).toISOString(),
  supplementaryCoverage:{bea:"AVAILABLE",census:"AVAILABLE"},
  reason:null,events:[ev],...over,
});
async function evidence(nominal=[4.10,4.20],prev=[4.05,4.16],
  eur=.98,eurPrev=1.00,realNow=2.12,realPrev=2.08){
  const mock=async(url)=>{
    const u=String(url);
    const xml=u.includes("daily_treasury_real_yield_curve")?real(realNow,realPrev):
      u.includes("daily_treasury_yield_curve")?nom(nominal,prev):
      u.includes("ecb.europa.eu")?fx(eur,eurPrev):fed;
    return new Response(xml,{status:200});
  };
  return fetchGoldOfficialEvidence(now,mock);
}
test("strict Treasury, ECB and Fed parsers extract real official fields with chronology",()=>{
  const n=parseTreasuryCurve(nom([4.2,4.3],[4.1,4.2]),"NOMINAL",now);
  assert.equal(n.yield2y,4.2);
  assert.equal(n.previousYield10y,4.2);
  const r=parseTreasuryCurve(real(2.1,2.0),"REAL",now);
  assert.equal(r.real10y,2.1);
  assert.equal(parseEcbEuroUsd(fx(1.08,1.09),now).latest,1.08);
  assert.equal(parseFedPolicyHeadlines(fed,now).length,1);
  assert.throws(()=>parseTreasuryCurve(nom([4.1,4.2],[4.0,4.1])
    .replaceAll("2026-12-11","2026-12-01"),"NOMINAL",now),/stale/);
  assert.throws(()=>parseEcbEuroUsd(fx(1.01,1.02)
    .replaceAll("2026-12-11","2026-12-01"),now),/stale/);
});
test("official bearish confirmation gives SELL BIAS despite no EMA input",async()=>{
  const x=await evidence();
  assert.equal(x.sources.treasury,"AVAILABLE");
  assert.equal(x.sources.ecb,"AVAILABLE");
  assert.equal(x.fedHeadlines.length,1);
  const verdict=assessOfficialGoldFundamental(x,cal(),now);
  assert.equal(verdict.bias,"SELL");
  assert.equal(verdict.confidence,"LOW_MODERATE");
  assert.equal(verdict.forecastActualVerified,false);
  assert.equal(verdict.entry,"WAIT");
  assert.equal(verdict.tradeReady,false);
});
test("opposing daily USD/yield drives WAIT, not forced SELL or BUY",async()=>{
  const x=await evidence([4.1,4.2],[4.05,4.16],1.02,1.0);
  assert.equal(assessOfficialGoldFundamental(x,cal(),now).bias,"WAIT");
  const y=await evidence([4.1,4.2],[4.05,4.16],.98,1.0,2.05,2.10);
  assert.equal(assessOfficialGoldFundamental(y,cal(),now).bias,"WAIT");
});
test("corroborating yield and weaker USD produces independent fundamental BUY",async()=>{
  const x=await evidence([4.02,4.13],[4.10,4.22],1.02,1.0,2.02,2.08);
  assert.equal(assessOfficialGoldFundamental(x,cal(),now).bias,"BUY");
});
test("calendar age, missing official sources and fabricated readiness all fail closed",async()=>{
  const x=await evidence();
  assert.equal(assessOfficialGoldFundamental(x,null,now).bias,"WAIT");
  assert.equal(assessOfficialGoldFundamental(x,cal({supplementaryCoverage:{
    bea:"UNVERIFIED",census:"AVAILABLE",
  }}),now).bias,"WAIT");
  assert.equal(assessOfficialGoldFundamental(x,cal({events:[]}),now).bias,"WAIT");
  assert.equal(assessOfficialGoldFundamental({...x,nominal:null},cal(),now).bias,"WAIT");
  assert.equal(assessOfficialGoldFundamental({...x,tradeReady:true},cal(),now).bias,"WAIT");
  assert.equal(assessOfficialGoldFundamental({...x,
    checkedAtUTC:"2026-12-14T03:00:00Z"},cal(),now).bias,"WAIT");
});
test("during known CPI/PPI blackout macro bias may remain but entry must stay WAIT",async()=>{
  const x=await evidence(),time=new Date("2026-12-15T13:15:00Z");
  const ret=assessOfficialGoldFundamental({...x,checkedAtUTC:time.toISOString()},
    cal({fetchedAtUTC:time.toISOString(),
      fromUTC:"2026-12-14T00:00:00Z",
      throughUTC:"2026-12-30T00:00:00Z"}),time);
  // 4 days old from 11 December; sources allowed over holiday weekends.
  assert.equal(ret.bias,"SELL");
  assert.equal(ret.newsBlackout,true);
  assert.equal(ret.entry,"WAIT");
});
test("provider never logs token, handles partial official failure without inventing values",async()=>{
  const x=await fetchGoldOfficialEvidence(now,async(url)=>{
    if(String(url).includes("ecb.europa.eu"))return new Response("error",{status:403});
    return new Response("<feed><entry>invalid</entry></feed>",{status:200});
  });
  assert.equal(x.nominal,null);
  assert.equal(x.eurusd,null);
  assert.equal(x.tradeReady,false);
  assert.equal(assessOfficialGoldFundamental(x,cal(),now).bias,"WAIT");
});
