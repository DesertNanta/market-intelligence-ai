import test from "node:test";
import assert from "node:assert/strict";
import {
  signIdxWatchFundamentalAudit,verifyIdxWatchFundamentalAudit,
  IDX_WATCH_FUNDAMENTAL_TTL_MS,
} from "../src/lib/idx-watch-fundamental-cache.ts";

const now=Date.parse("2026-12-12T04:00:00.000Z");
const uid="the-user-uuid",secret="server-only-test-key-2026";
const example=()=>({
  symbol:"UNTR",checkedAtUTC:new Date(now-1000).toISOString(),
  fundamental:{
    source:"EODHD_FUNDAMENTALS",status:"PASS",financialYear:"2025",
    roePercent:17.1,netMarginPercent:11.2,peTrailing:12,epsIDR:1100,
    annualNetIncomeGrowthPercent:5,reasons:["Lolos filter; bukan harga wajar"],
  },
});
test("signed WATCH audit is per-account, per-ticker, 24h, and survives JSONB key reordering",()=>{
  const signed=signIdxWatchFundamentalAudit(example(),uid,secret);
  const reversed=(v)=>{
    if(Array.isArray(v))return v.map(reversed);
    if(v&&typeof v==="object")
      return Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reversed(x)]));
    return v;
  };
  assert.equal(verifyIdxWatchFundamentalAudit(reversed(signed),"UNTR",uid,secret,now)?.fundamental.status,"PASS");
  assert.equal(verifyIdxWatchFundamentalAudit(signed,"UNTR","another-user",secret,now),null);
  assert.equal(verifyIdxWatchFundamentalAudit(signed,"BBCA",uid,secret,now),null);
  assert.equal(verifyIdxWatchFundamentalAudit(signed,"UNTR",uid,"rotated-api-key",now),null);
  assert.equal(verifyIdxWatchFundamentalAudit(signed,"UNTR",uid,secret,now+IDX_WATCH_FUNDAMENTAL_TTL_MS),null);
});
test("WATCH fundamental status cannot be forged by editing user-writable app_settings",()=>{
  const signed=signIdxWatchFundamentalAudit(example(),uid,secret);
  for(const mutation of [
    e=>{e.data.fundamental.status="FAIL";},
    e=>{e.data.fundamental.roePercent=99;},
    e=>{e.data.symbol="BBCA";},
    e=>{e.data.checkedAtUTC=new Date(now).toISOString();},
  ]){
    const bad=structuredClone(signed);
    mutation(bad);
    assert.equal(verifyIdxWatchFundamentalAudit(bad,"UNTR",uid,secret,now),null);
  }
});
test("provider UNAVAILABLE audit remains UNAVAILABLE in the cache and never represents BUY",()=>{
  const snapshot=example();
  snapshot.fundamental.status="UNAVAILABLE";
  snapshot.fundamental.reasons=["Akses paket fundamental tidak tersedia"];
  for(const key of ["roePercent","netMarginPercent","peTrailing","epsIDR","annualNetIncomeGrowthPercent"])
    snapshot.fundamental[key]=null;
  snapshot.fundamental.financialYear=null;
  const signed=signIdxWatchFundamentalAudit(snapshot,uid,secret);
  assert.equal(verifyIdxWatchFundamentalAudit(signed,"UNTR",uid,secret,now)?.fundamental.status,"UNAVAILABLE");
  assert.ok(!JSON.stringify(signed).includes(secret));
  assert.ok(!("decision" in signed.data));
});
test("invalid fundamental values and malformed snapshots fail closed",()=>{
  const bad=example();bad.fundamental.roePercent=Number.POSITIVE_INFINITY;
  assert.throws(()=>signIdxWatchFundamentalAudit(bad,uid,secret));
  assert.equal(verifyIdxWatchFundamentalAudit({}, "UNTR",uid,secret,now),null);
  assert.equal(verifyIdxWatchFundamentalAudit(null, "UNTR",uid,secret,now),null);
});
