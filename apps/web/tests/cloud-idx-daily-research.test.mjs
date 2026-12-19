import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {calculateCloudIdxDailyResearch} from "../src/lib/cloud-idx-daily-research.ts";
import {validateCloudIdxDailySnapshot} from "../src/lib/cloud-idx-daily-snapshot.ts";
import {MarketDataError} from "../src/lib/eodhd-provider.ts";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const sql=read("../../../supabase/migrations/20261215143000_idx_daily_cloud_research.sql");
const cron=read("../src/app/api/cron/idx-daily/route.ts");
const route=read("../src/app/api/cloud/idx/daily/route.ts");
const config=JSON.parse(read("../vercel.json"));
const panel=read("../src/components/cloud-idx-daily-panel.tsx");
const dashboard=read("../src/components/mobile-cloud-research-panels.tsx");
const now=new Date("2026-12-15T13:02:00Z");
const ticker={symbol:"BBCA",name:"Bank Central Asia",sector:null,
  marketCapUsd:null,avgVolume200:null};
const universe={mode:"CURATED_IDX_SAMPLE",source:"CURATED_TICKER_LIST",
  candidates:[ticker],candidateUniverseCount:1,coverageNote:"Sampel emiten besar BEI",
  providerCreditsPerDiscovery:0};
const fails={discover:async()=>universe,
  candles:async()=>{throw new MarketDataError("PROVIDER_QUOTA","quota",429);},
  fundamentals:async()=>{throw Error("must not call");}};
test("IDX auto research fails closed on quota, never fabricates BUY",async()=>{
  const v=await calculateCloudIdxDailyResearch(now,fails);
  assert.equal(v.status,"PARTIAL");
  assert.equal(v.topCandidates.length,0);
  assert.equal(v.analyzed,0);
  assert.equal(v.fundamentalsRequested,0);
});
test("IDX auto research fails closed without EODHD screener and contains bounded fields",async()=>{
  const v=await calculateCloudIdxDailyResearch(now,{
    ...fails,discover:async()=>{throw new MarketDataError("PROVIDER_QUOTA","quota",429);},
  });
  assert.equal(v.status,"UNAVAILABLE");
  assert.equal(v.topCandidates.length,0);
  assert.equal(v.version,"IDX_DAILY_CLOUD_V1");
});
test("stale or invalid cloud report never returns prior BUY candidates",()=>{
  const item={symbol:"BBCA",name:"Bank Central Asia",date:"2026-12-15",
    close:10000,entry:9900,stopLoss:9800,takeProfit1:10600,score:80,
    sector:null,rsi14:55,rvol20:1,turnover20IDR:1e10,
    roePercent:12,peTrailing:20};
  const report={version:"IDX_DAILY_CLOUD_V1",source:"EODHD",
    generatedAt:"2026-12-15T13:01:00Z",status:"READY",
    mode:"CURATED_IDX_SAMPLE",scope:"Sampel emiten besar",
    selected:1,analyzed:1,fundamentalsRequested:1,
    topCandidates:[item],note:"Kandidat EOD bersyarat"};
  const row={run_date:"2026-12-15",status:"READY",
    generated_at:"2026-12-15T13:02:00Z",report};
  assert.equal(validateCloudIdxDailySnapshot(row,now).topCandidates.length,1);
  assert.equal(validateCloudIdxDailySnapshot(row,
    new Date("2026-12-20T13:02:00Z")).status,"STALE");
  assert.equal(validateCloudIdxDailySnapshot({...row,status:"WAIT"},
    now).topCandidates.length,0);
  assert.equal(validateCloudIdxDailySnapshot({...row,report:{...report,
    topCandidates:[{...item,stopLoss:10200}]}},now).status,"UNAVAILABLE");
});
test("database restricts readers and two publishing RPCs require Vault secret",()=>{
  assert.match(sql,/cloud_idx_daily_research_scan enable row level security/);
  assert.match(sql,/grant select on public\.cloud_idx_daily_research_scan to authenticated/);
  assert.match(sql,/market_idx_cloud_publish_key/);
  assert.match(sql,/private\.idx_daily_publish_token_valid\(p_secret\)/);
  assert.match(sql,/run_date is distinct from p_day/);
  assert.match(sql,/status='RUNNING'/);
  assert.ok(sql.includes("check(status in('RUNNING','READY','WAIT','PARTIAL','UNAVAILABLE'))"));
  assert.doesNotMatch(sql,/service_role|orders|telegram_chat_id|INSERT INTO .*positions/i);
});
test("cron is one bounded production-only daily schedule protected by CRON_SECRET",()=>{
  assert.deepEqual(config.crons,[{path:"/api/cron/idx-daily",schedule:"0 13 * * *"}]);
  assert.match(cron,/process\.env\.CRON_SECRET/);
  assert.match(cron,/request\.headers\.get\("authorization"\)/);
  assert.match(cron,/process\.env\.IDX_CLOUD_PUBLISH_SECRET/);
  assert.match(cron,/weekday===0\|\|weekday===6/);
  assert.match(cron,/claim_idx_daily_research_scan/);
  assert.match(cron,/publish_idx_daily_research_scan/);
  assert.doesNotMatch(cron,/service_role|sendOrder|placeOrder/i);
});
test("phone reads cached server-produced research; deep EOD scan requires user tap",()=>{
  assert.match(route,/db\.auth\.getUser\(\)/);
  assert.match(route,/validateCloudIdxDailySnapshot/);
  assert.match(route,/tradeReady:false,automaticOrders:false/);
  assert.doesNotMatch(dashboard,/CloudIdxDailyPanel/);
  assert.match(dashboard,/IdxScreenerLauncher/);
  assert.match(dashboard,/News High Impact XAUUSD/);
  assert.match(panel,/WAIT — belum ada kandidat BUY/);
  assert.match(panel,/tidak/);
});
