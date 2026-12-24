import test from "node:test";
import assert from "node:assert/strict";
import {fetchUsMacroCalendar} from "../src/lib/us-macro-provider.ts";
const now=new Date("2026-12-12T11:00:00.000Z");
const data=[{country:"US",type:"CPI",date:"2026-12-15 13:30:00",
  actual:null,estimate:2.5,previous:2.4,period:"Nov"}];
test("provider fixed EODHD origin and bounded US time window, no key in JSON response",async()=>{
  let url,options;
  const fetcher=async(u,o)=>{url=new URL(u);options=o;
    return new Response(JSON.stringify(data),{
      headers:{"content-type":"application/json"},status:200,
    });};
  const out=await fetchUsMacroCalendar("secret-provider-token",now,fetcher);
  assert.equal(url.origin,"https://eodhd.com");
  assert.equal(url.pathname,"/api/economic-events");
  assert.equal(url.searchParams.get("country"),"US");
  assert.equal(url.searchParams.get("from"),"2026-12-11");
  assert.equal(url.searchParams.get("limit"),"500");
  assert.equal(url.searchParams.get("api_token"),"secret-provider-token");
  assert.equal(options.redirect,"error");
  assert.equal(out.status,"AVAILABLE");
  assert.equal(out.events[0].kind,"CPI");
  assert.ok(!JSON.stringify(out).includes("secret-provider-token"));
});
test("no entitlement, invalid key, quota, malformed/empty/truncated data all fail closed",async()=>{
  for(const status of [401,402,403,429,500]){
    const provider=async()=>new Response("Denied",{status});
    const result=await fetchUsMacroCalendar("test-provider-key",now,provider);
    assert.equal(result.status,"UNAVAILABLE");
    assert.deepEqual(result.events,[]);
  }
  const empty=async()=>new Response("[]",{status:200,headers:{"content-type":"application/json"}});
  assert.equal((await fetchUsMacroCalendar("test-provider-key",now,empty)).status,"UNAVAILABLE");
  const truncated=async()=>new Response(JSON.stringify(
    Array.from({length:500},()=>data[0])),{
    status:200,headers:{"content-type":"application/json"},
  });
  assert.equal((await fetchUsMacroCalendar("test-provider-key",now,truncated)).status,"UNAVAILABLE");
  const invalid=async()=>new Response("<html>ok</html>",{status:200,
    headers:{"content-type":"text/html"}});
  assert.equal((await fetchUsMacroCalendar("test-provider-key",now,invalid)).status,"UNAVAILABLE");
  assert.equal((await fetchUsMacroCalendar("demo",now,empty)).status,"UNAVAILABLE");
});
