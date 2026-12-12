import test from "node:test";
import assert from "node:assert/strict";
import {
  curatedIdxCandidates,normalizeIdxScreenerResponse,discoverIdxUniverse,
} from "../src/lib/idx-market-discovery.ts";
import {
  rankIdxCandidate,selectIdxBuyCandidates,
} from "../src/lib/idx-market-recommendations.ts";
import { MarketDataError } from "../src/lib/eodhd-provider.ts";

const sample={
  data:[
    {code:"BBCA",name:"Bank Central Asia",exchange:"JK",market_capitalization:400_000_000_000,avgvol_200d:50_000_000},
    {code:"BMRI.JK",name:"Bank Mandiri",exchange:"JK",market_capitalization:40_000_000_000,avgvol_200d:40_000_000},
    {code:"AAPL",name:"US company",exchange:"US",market_capitalization:1_000_000_000,avgvol_200d:1_000_000},
    {code:"BBCA",name:"duplicate",exchange:"JK",market_capitalization:500_000_000,avgvol_200d:2_000_000},
    {code:"INVALID/SYMBOL",name:"broken",exchange:"JK",market_capitalization:500_000_000,avgvol_200d:2_000_000},
    {code:"DEMO",name:"Missing volume",exchange:"JK",market_capitalization:500_000_000,avgvol_200d:null},
  ],
};
const fixture=(drift=1.5,length=120,base=2600,volume=20_000_000)=>
  Array.from({length},(_,i)=>{
    const epoch=Date.UTC(2026,7,5+i);
    const close=base+drift*i+10*Math.sin(i*.9);
    return {time:new Date(epoch).toISOString(),epoch,open:close-.5,
      high:close+15,low:close-15,close,volume:volume+i};
  });
const candidate=(symbol="BBCA")=>({
  symbol,name:"Issuer "+symbol,marketCapUsd:50_000_000_000,avgVolume200:30_000_000,
});
const now=new Date("2026-12-03T06:00:00Z");

test("exchange-specific EODHD screener normalization rejects foreign/invalid/duplicate tickers",()=>{
  const x=normalizeIdxScreenerResponse(sample);
  assert.deepEqual(x.map(v=>v.symbol),["BBCA","BMRI"]);
  assert.equal(x[0].name,"Bank Central Asia");
  assert.ok(x.every(v=>v.marketCapUsd>0 && v.avgVolume200>0));
  assert.throws(()=>normalizeIdxScreenerResponse({notData:true}),/daftar/i);
  assert.throws(()=>normalizeIdxScreenerResponse({data:Array.from({length:101},()=>sample.data[0])}),/tidak valid/i);
});

test("automatic discovery asks only fixed EODHD origin and authenticates using server-side token",async()=>{
  const calls=[];
  const fetcher=async(url,options)=>{
    calls.push({url,options});
    return new Response(JSON.stringify(sample),{
      status:200,headers:{"content-type":"application/json"},
    });
  };
  const r=await discoverIdxUniverse("secret-test-key",fetcher);
  assert.equal(r.mode,"EODHD_SCREENER");
  assert.equal(r.source,"EODHD_SCREENER");
  assert.equal(r.providerCreditsPerDiscovery,5);
  assert.deepEqual(r.candidates.map(x=>x.symbol),["BBCA","BMRI"]);
  assert.equal(calls.length,1);
  const u=new URL(calls[0].url);
  assert.equal(u.origin,"https://eodhd.com");
  assert.equal(u.pathname,"/api/screener");
  assert.equal(u.searchParams.get("api_token"),"secret-test-key");
  assert.deepEqual(JSON.parse(u.searchParams.get("filters")),
    [["exchange","=","jk"],["market_capitalization",">",25000000],
    ["avgvol_200d",">",1000000],["adjusted_close",">",50]]);
  assert.equal(u.searchParams.get("limit"),"25");
  assert.equal(u.searchParams.get("sort"),"avgvol_200d.desc");
  assert.equal(calls[0].options.redirect,"error");
});

test("missing screener plan 403 gives honest predefined IDX sample, not counterfeit whole-market results",async()=>{
  const fetcher=async()=>new Response("Forbidden",{status:403});
  const r=await discoverIdxUniverse("valid-key",fetcher);
  assert.equal(r.mode,"CURATED_IDX_SAMPLE");
  assert.equal(r.providerCreditsPerDiscovery,0);
  assert.equal(r.candidates.length,8);
  assert.ok(r.coverageNote.includes("bukan seluruh BEI"));
  assert.deepEqual(r.candidates,curatedIdxCandidates());
  assert.throws(()=>curatedIdxCandidates(9));
});

test("provider quota or bad auth never trigger unrestricted fallback scanning",async()=>{
  const tooMany=async()=>new Response("quota",{status:429});
  await assert.rejects(()=>discoverIdxUniverse("valid-key",tooMany),
    error=>error instanceof MarketDataError && error.code==="PROVIDER_QUOTA");
  const denied=async()=>new Response("bad key",{status:401});
  await assert.rejects(()=>discoverIdxUniverse("valid-key",denied),
    error=>error instanceof MarketDataError && error.code==="PROVIDER_UNAVAILABLE");
  await assert.rejects(()=>discoverIdxUniverse("demo",denied),
    error=>error instanceof MarketDataError && error.code==="PROVIDER_NOT_CONFIGURED");
});

test("real downloaded EOD hypothetically bullish yields BUY with a transparent non-probabilistic priority score",()=>{
  const bars=fixture();
  const frozen=JSON.stringify(bars);
  const r=rankIdxCandidate(candidate(),bars,now);
  assert.equal(r.eligibleBuy,true);
  assert.equal(r.summary.decision,"BUY");
  assert.ok(r.score>0&&r.score<=100);
  assert.ok(r.summary.entry>r.summary.close);
  assert.ok(r.summary.takeProfit1>r.summary.entry);
  assert.ok(r.estimated20DayTurnoverIdr>1e9);
  assert.ok(!("winProbability" in r));
  assert.equal(JSON.stringify(bars),frozen);
});

test("negative trend, stale EOD, low liquidity, no volumes and overextended filters do not become BUY candidates",()=>{
  const datasets=[
    [fixture(-1.5),now],
    [fixture(1.5),new Date("2027-01-20T06:00:00Z")],
    [fixture(1.5,120,2600,100),now],
    [fixture().map(bar=>({...bar,volume:null})),now],
    [fixture(.05,120,85),now],
  ];
  for(const [bars,clock] of datasets){
    const result=rankIdxCandidate(candidate(),bars,clock);
    assert.equal(result.eligibleBuy,false);
    assert.equal(result.score,0);
    assert.ok(result.eligibilityReasons.length>0);
  }
});

test("top BUY list ranks only eligible stocks, deterministic tie break and max five",()=>{
  const base=rankIdxCandidate(candidate("BBCA"),fixture(),now);
  const list=[
    {...base,symbol:"ZZZZ",score:65},
    {...base,symbol:"AAXX",score:85},
    {...base,symbol:"BBRI",score:75},
    {...base,symbol:"ZZZA",score:65},
    {...base,symbol:"WAIT",score:99,eligibleBuy:false},
    {...base,symbol:"CCDD",score:40},
    {...base,symbol:"DDDD",score:40},
    {...base,symbol:"EEEE",score:40},
  ];
  assert.deepEqual(selectIdxBuyCandidates(list).map(v=>v.symbol),
    ["AAXX","BBRI","ZZZA","ZZZZ","CCDD"]);
  assert.throws(()=>selectIdxBuyCandidates(list,6));
  assert.equal(selectIdxBuyCandidates([]).length,0);
});

test("predefined fallback contains truthful bounded stock names and no broker quote or simulated candle",()=>{
  const fallback=curatedIdxCandidates();
  assert.ok(fallback.every(v=>v.symbol.length===4&&v.marketCapUsd===null&&v.avgVolume200===null));
  assert.ok(!JSON.stringify(fallback).includes("close"));
});


test("market discovery preserves vendor sector classification without inventing one for fallback",()=>{
  const payload={data:[{
    code:"BBCA",name:"Bank Central Asia",exchange:"JK",
    market_capitalization:450_000_000_000,avgvol_200d:50_000_000,
    sector:"Financial Services",
  }]};
  const [candidate]=normalizeIdxScreenerResponse(payload);
  assert.equal(candidate.sector,"Financial Services");
  assert.ok(curatedIdxCandidates().every(c=>c.sector===null));
});

test("ranking applies an observable RVOL20/entry distance/stop distance research gate",()=>{
  const strong=rankIdxCandidate(
    {...candidate(),sector:"Financial Services"},fixture(),now);
  assert.equal(strong.eligibleBuy,true);
  assert.equal(strong.sector,"Financial Services");
  assert.ok(strong.entryDistancePercent!==null&&
    strong.entryDistancePercent>=0&&strong.entryDistancePercent<=7);
  assert.ok(strong.stopDistancePercent!==null&&
    strong.stopDistancePercent>0&&strong.stopDistancePercent<=8);
  assert.ok(strong.selectionNotes.some(s=>s.includes("bukan win rate")));
  const lowRVOL=fixture();
  lowRVOL[lowRVOL.length-1]={...lowRVOL.at(-1),volume:10000};
  const rejected=rankIdxCandidate(candidate(),lowRVOL,now);
  assert.equal(rejected.eligibleBuy,false);
  assert.ok(rejected.eligibilityReasons.some(x=>x.includes("RVOL20")));
});

test("sector concentration cap is two when provider supplies reliable labels",()=>{
  const base=rankIdxCandidate({...candidate(),sector:"Financial Services"},fixture(),now);
  assert.equal(base.eligibleBuy,true);
  const all=[
    {...base,symbol:"BANKA",score:95,sector:"Financial Services"},
    {...base,symbol:"BANKB",score:90,sector:"Financial Services"},
    {...base,symbol:"BANKC",score:85,sector:"Financial Services"},
    {...base,symbol:"TELCO",score:80,sector:"Telecommunication Services"},
    {...base,symbol:"MINER",score:70,sector:null},
  ];
  assert.deepEqual(selectIdxBuyCandidates(all).map(x=>x.symbol),
    ["BANKA","BANKB","TELCO","MINER"]);
  assert.equal(selectIdxBuyCandidates(all,2).length,2);
});

test("real market price screen accepts above Rp50, not equal to Rp50",()=>{
  const over=fixture(0.6,120,52);
  const ref=rankIdxCandidate(candidate(),over,now);
  assert.ok(!ref.eligibilityReasons.some(reason=>reason.includes("Harga harus di atas Rp50")));
  const lower=fixture(.02,120,35);
  const atOrBelow=rankIdxCandidate(candidate(),lower,now);
  assert.equal(atOrBelow.eligibleBuy,false);
  assert.ok(atOrBelow.eligibilityReasons.some(reason=>reason.includes("Harga harus di atas Rp50")));
});

test("stocks over Rp5,000 are not rejected solely for price; floor is strictly above Rp50",()=>{
  const pricey=rankIdxCandidate(candidate(),fixture(1.5,120,7500),now);
  assert.ok(!pricey.eligibilityReasons.some(reason=>reason.includes("maksimal Rp5.000")));
  assert.ok(!pricey.eligibilityReasons.some(reason=>reason.includes("Harga harus di atas Rp50")));
  const tooLow=rankIdxCandidate(candidate(),fixture(.02,120,30),now);
  assert.ok(tooLow.eligibilityReasons.some(reason=>reason.includes("Harga harus di atas Rp50")));
});

test("WAIT/SELL without a BUY plan is not incorrectly diagnosed as too-distant entry or stop",()=>{
  const declining=rankIdxCandidate(candidate(),fixture(-1.5),now);
  assert.notEqual(declining.summary.decision,"BUY");
  assert.ok(declining.eligibilityReasons.some(x=>x.includes("Tidak ada setup BUY")));
  assert.ok(!declining.eligibilityReasons.some(x=>x.includes("Entry breakout BUY")));
  assert.ok(!declining.eligibilityReasons.some(x=>x.includes("Stop BUY")));
});
