import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseOfficialBlsPressRelease,fetchOfficialBlsPressRelease}
  from "../src/lib/gold-official-bls-press.ts";
import {buildGoldHighImpactNewsHub} from "../src/lib/gold-high-impact-hub.ts";

const now=new Date("2026-12-25T00:30:00.000Z");
const cpi=[
  "<!DOCTYPE html><html><body><header>BLS</header>",
  "<h1>CONSUMER PRICE INDEX - NOVEMBER 2026</h1>",
  "<p>The Consumer Price Index for All Urban Consumers (CPI-U)",
  "decreased 0.1 percent on a seasonally adjusted basis in November",
  "after rising 0.4 percent in October.</p>",
  "<p>The index for all items less food and energy rose 0.2 percent in November.</p>",
  "</body></html>",
].join(" ");
const ppi=[
  "<!DOCTYPE html><html><body>",
  "<h1>PRODUCER PRICE INDEXES - NOVEMBER 2026</h1>",
  "<p>The Producer Price Index for final demand fell 0.1 percent in November,",
  "seasonally adjusted, the U.S. Bureau of Labor Statistics reported today.</p>",
  "</body></html>",
].join(" ");
const officialBase={source:"OFFICIAL_BLS_FED",status:"PARTIAL",
  fetchedAtUTC:now.toISOString(),fromUTC:"2026-11-10T00:00:00.000Z",
  throughUTC:"2027-02-01T00:00:00.000Z",reason:"Fed source unverified"};
const event=(kind,label,atUTC)=>({
  id:"BLS:"+kind+":"+atUTC,kind,label,atUTC,country:"US",
  actual:null,estimate:null,previous:null,period:null,
  priority:"HIGH_CATEGORY_HEURISTIC",
});
test("BLS release parses matching November CPI headline/core monthly values",()=>{
  const out=parseOfficialBlsPressRelease(cpi,"CPI","2026-11",now);
  assert.ok(out);
  assert.equal(out.source,"BLS_OFFICIAL_PRESS_RELEASE");
  assert.equal(out.items.length,2);
  assert.equal(out.items[0].value,-0.1);
  assert.equal(out.items[1].value,0.2);
  assert.ok(out.items.every(x=>x.method==="PUBLISHED_PRESS_RELEASE_MONTHLY_CHANGE"));
});
test("PPI official press yields published final-demand monthly decline",()=>{
  const out=parseOfficialBlsPressRelease(ppi,"PPI","2026-11",now);
  assert.ok(out);
  assert.equal(out.items[0].metric,"HEADLINE_PPI_MOM");
  assert.equal(out.items[0].value,-0.1);
});
test("wrong reference month or unrelated release never produces actual",()=>{
  assert.equal(parseOfficialBlsPressRelease(cpi,"CPI","2026-12",now),null);
  assert.equal(parseOfficialBlsPressRelease(ppi,"CPI","2026-11",now),null);
  assert.equal(parseOfficialBlsPressRelease("<html>No release</html>",
    "PPI","2026-11",now),null);
});
test("press fetch uses approved government URL only; denied source fails",async()=>{
  const seen=[];
  const fetcher=async(url,opts)=>{
    seen.push([url,opts.method,opts.redirect]);
    return new Response(cpi,{status:200,headers:{"content-type":"text/html"}});
  };
  const out=await fetchOfficialBlsPressRelease("CPI","2026-11",now,fetcher);
  assert.equal(out.items[0].value,-0.1);
  assert.deepEqual(seen,[["https://www.bls.gov/news.release/cpi.nr0.htm","GET","error"]]);
  await assert.rejects(()=>fetchOfficialBlsPressRelease("PPI","2026-11",now,
    async()=>new Response("Forbidden",{status:403})));
});
test("hub attaches BLS CPI/PPI press actual but neither forecast nor executable orders",()=>{
  const official={...officialBase,events:[
    event("CPI","Consumer Price Index for November 2026",
      "2026-12-10T13:30:00.000Z"),
    event("PPI","Producer Price Index for November 2026",
      "2026-12-15T13:30:00.000Z"),
  ]};
  const out=buildGoldHighImpactNewsHub(official,null,now,[
    parseOfficialBlsPressRelease(cpi,"CPI","2026-11",now),
    parseOfficialBlsPressRelease(ppi,"PPI","2026-11",now),
  ]);
  assert.equal(out.events.length,2);
  assert.equal(out.events[0].officialPublished.value,-0.1);
  assert.equal(out.events[0].officialPublished.source,"BLS_OFFICIAL_PRESS_RELEASE");
  assert.equal(out.events[1].officialPublished.value,-0.1);
  assert.equal(out.events[1].actual,null);
  assert.equal(out.events[1].estimate,null);
  assert.equal(out.events[1].direction,"WAIT");
  assert.equal(out.tradeReady,false);
  assert.equal(out.automaticOrders,false);
});
test("authenticated news endpoint retains two official fallbacks and no trading",()=>{
  const api=readFileSync(new URL("../src/app/api/macro/gold-high-impact/route.ts",import.meta.url),"utf8");
  assert.match(api,/fetchOfficialBlsPressRelease/);
  assert.match(api,/getOfficialBlsPublishedData/);
  assert.match(api,/now\.getTime\(\)-2\*60_000/);
  assert.match(api,/tradeReady:false,automaticOrders:false/);
});

test("a long official site header before the dated release is not mistaken for missing actual",()=>{
  const longHeader="<nav>"+("Navigation and release links ".repeat(350))+"</nav>";
  const wrapped=cpi.replace("<header>BLS</header>","<header>BLS</header>"+longHeader);
  const parsed=parseOfficialBlsPressRelease(wrapped,"CPI","2026-11",now);
  assert.ok(parsed);
  assert.equal(parsed.items[0].value,-0.1);
});

test("unchanged inflation release is a real official 0.0% actual, not missing",()=>{
  const sample=cpi.replace(
    "decreased 0.1 percent on a seasonally adjusted basis in November",
    "was unchanged on a seasonally adjusted basis in November");
  const result=parseOfficialBlsPressRelease(sample,"CPI","2026-11",now);
  assert.ok(result);
  assert.equal(result.items.find(x=>x.metric==="HEADLINE_CPI_MOM").value,0);
});
