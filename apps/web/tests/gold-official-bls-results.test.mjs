import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  BLS_SERIES,parseBlsTimeseriesPayload,parseOfficialBlsReferenceMonth,
  interpretBlsMonthlyPublishedData,getOfficialBlsPublishedData,
} from "../src/lib/gold-official-bls-results.ts";

const now=new Date("2026-12-15T15:30:00.000Z");
const monthly=(seriesID,nov,oct)=>({seriesID,data:[
  {year:"2026",period:"M11",periodName:"November",value:String(nov)},
  {year:"2026",period:"M10",periodName:"October",value:String(oct)},
]});
const sample={status:"REQUEST_SUCCEEDED",message:[],Results:{series:[
  monthly(BLS_SERIES.HEADLINE_CPI,320.2,319.3),
  monthly(BLS_SERIES.CORE_CPI,328.5,327.5),
  monthly(BLS_SERIES.HEADLINE_PPI,221.4,220.9),
  monthly(BLS_SERIES.NONFARM_PAYROLL,160200,160010),
  monthly(BLS_SERIES.UNEMPLOYMENT,4.3,4.2),
]}};
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("BLS official series IDs and reference months are explicit (never release date inference)",()=>{
  assert.equal(BLS_SERIES.CORE_CPI,"CUSR0000SA0L1E");
  assert.equal(BLS_SERIES.NONFARM_PAYROLL,"CES0000000001");
  assert.equal(parseOfficialBlsReferenceMonth("Consumer Price Index for November 2026"),
    "2026-11");
  assert.equal(parseOfficialBlsReferenceMonth("Employment Situation for December 2026"),
    "2026-12");
  assert.equal(parseOfficialBlsReferenceMonth("Consumer Price Index"),null);
  assert.equal(parseOfficialBlsReferenceMonth("Employment Situation for someday"),null);
});
test("BLS values are calculated from matched monthly series, not fake forecast",()=>{
  const data=parseBlsTimeseriesPayload(sample,now);
  const r=interpretBlsMonthlyPublishedData(data,"2026-11",now);
  assert.equal(r.version,"BLS_PUBLISHED_SERIES_V1");
  assert.equal(r.status,"AVAILABLE");
  assert.equal(r.items.length,5);
  assert.equal(r.items.find(x=>x.metric==="CORE_CPI_MOM")?.value,
    Number(((328.5/327.5-1)*100).toFixed(3)));
  assert.equal(r.items.find(x=>x.metric==="NONFARM_PAYROLL_CHANGE_K")?.value,190);
  assert.equal(r.items.find(x=>x.metric==="HEADLINE_PPI_MOM")?.value,
    Number(((221.4/220.9-1)*100).toFixed(3)));
  assert.equal(r.items.find(x=>x.metric==="UNEMPLOYMENT_RATE")?.value,4.3);
  assert.match(r.disclaimer,/bukan salinan angka pertama/i);
  assert.match(r.disclaimer,/konsensus/i);
  assert.equal(r.items.some(x=>"estimate" in x||"forecast" in x),false);
});
test("missing release month is PERIOD_MISSING, not previous month's actual",()=>{
  const d=parseBlsTimeseriesPayload(sample,now);
  const missing=interpretBlsMonthlyPublishedData(d,"2026-12",now);
  assert.equal(missing.status,"PERIOD_MISSING");
  assert.deepEqual(missing.items,[]);
});
test("provider rejects malformed response, unknown IDs, future and ambiguous data",()=>{
  assert.throws(()=>parseBlsTimeseriesPayload({status:"REQUEST_FAILED"},now));
  assert.throws(()=>parseBlsTimeseriesPayload({
    status:"REQUEST_SUCCEEDED",Results:{series:[monthly("FAKE999",1,2)]}},now));
  const weird={status:"REQUEST_SUCCEEDED",Results:{series:[
    {seriesID:BLS_SERIES.CORE_CPI,data:[
      {year:"2026",period:"M12",value:"9999"},
      {year:"2026",period:"M11",value:"300"},
      {year:"2026",period:"M10",value:"299"},
      {year:"2026",period:"M09",value:"not-a-number"},
      {year:"2026",period:"M13",value:"1"},
    ]},
  ]}};
  const data=parseBlsTimeseriesPayload(weird,now);
  assert.equal(data.get(BLS_SERIES.CORE_CPI).has("2026-12"),false);
  assert.equal(data.get(BLS_SERIES.CORE_CPI).has("2026-09"),false);
  assert.equal(interpretBlsMonthlyPublishedData(data,"2026-11",now)
    .items.find(x=>x.metric==="CORE_CPI_MOM").value,
    Number(((300/299-1)*100).toFixed(3)));
});
test("BLS free API calls are POST, bounded, and fail closed on access errors",async()=>{
  const calls=[];
  const fake=async(url,init)=>{
    calls.push({url,init});
    return new Response(JSON.stringify(sample),{
      status:200,headers:{"Content-Type":"application/json"},
    });
  };
  const out=await getOfficialBlsPublishedData("2026-11",now,fake);
  assert.equal(out.status,"AVAILABLE");
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,"https://api.bls.gov/publicAPI/v1/timeseries/data/");
  assert.equal(calls[0].init.method,"POST");
  assert.equal(calls[0].init.redirect,"error");
  assert.equal(JSON.parse(calls[0].init.body).seriesid.length,5);
  assert.equal(calls[0].init.body.includes("api_token"),false);
  await assert.rejects(()=>getOfficialBlsPublishedData("2026-11",now,
    async()=>new Response("Forbidden",{status:403})));
});
test("authenticated API requires real official BLS schedule and post-news window",()=>{
  const api=read("../src/app/api/macro/gold-high-impact/bls-results/route.ts");
  const panel=read("../src/components/gold-official-bls-results-panel.tsx");
  const parent=read("../src/components/gold-high-impact-news-analyzer-panel.tsx");
  assert.match(api,/db\.auth\.getUser\(\)/);
  assert.match(api,/fetchOfficialUsCalendar\(now\)/);
  assert.match(api,/\["AVAILABLE","PARTIAL"\]\.includes\(official\.status\)/);
  assert.match(api,/e\.id===eventId/);
  assert.match(api,/age<45\*60_000/);
  assert.match(api,/age>45\*86400_000/);
  assert.match(api,/parseOfficialBlsReferenceMonth\(event\.label\)/);
  assert.match(api,/getOfficialBlsPublishedData/);
  assert.match(api,/actualFirstReleaseVerified:false/);
  assert.match(api,/forecastVerified:false/);
  assert.match(api,/tradeReady:false,automaticOrders:false/);
  assert.doesNotMatch(api,/orders|placeOrder|service_role|NEXT_PUBLIC_EODHD/);
  assert.match(parent,/GoldOfficialBlsResultsPanel/);
  assert.match(panel,/Periksa angka BLS/);
  assert.match(panel,/bukan actual pertama/i);
});


test("official BLS review API keeps historical 45-day CPI/PPI access rather than 23 hours",()=>{
  const api=readFileSync(new URL("../src/app/api/macro/gold-high-impact/bls-results/route.ts",import.meta.url),"utf8");
  const panel=readFileSync(new URL("../src/components/gold-official-bls-results-panel.tsx",import.meta.url),"utf8");
  assert.match(api,/age>45\*86400_000/);
  assert.match(panel,/age<=45\*86400_000/);
  assert.doesNotMatch(api,/age>23\*3600_000/);
});
