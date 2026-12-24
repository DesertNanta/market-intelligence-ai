import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";

const root=new URL("../../../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");

test("production MT5 origins are explicit and do not permit wildcard outsiders",()=>{
  const bridge=read("tools/mt5_bridge/bridge.py");
  assert.match(bridge,/https:\/\/market-intelligence-ai-black\.vercel\.app/);
  assert.match(bridge,/https:\/\/market-intelligence-ai-ashnelmuhammad-5508\.vercel\.app/);
  assert.match(bridge,/PREVIEW_PATTERN/);
  assert.doesNotMatch(bridge,/Access-Control-Allow-Origin", "\*"/);
  assert.match(bridge,/HOST = "127\.0\.0\.1"/);
  assert.match(bridge,/def do_POST\(self\)/);
  assert.match(bridge,/405/);
  assert.doesNotMatch(bridge,/\.order_send\(/);
});

test("single-click Windows connector reuses expected read-only bridge",()=>{
  const path="HUBUNGKAN_MT5_LOKAL.bat";
  assert.equal(existsSync(new URL(path,root)),true);
  const launcher=read(path);
  assert.match(launcher,/HFM_MT5_BRIDGE_V1/);
  assert.match(launcher,/LOCAL_READ_ONLY/);
  assert.match(launcher,/JALANKAN_BRIDGE_HFM\.bat/);
  assert.match(launcher,/market-intelligence-ai-black\.vercel\.app\/workspace\/gold/);
  assert.doesNotMatch(launcher,/taskkill|order_send|password\s*=|\bshutdown\b/i);
});

test("public landing matches actual shipped functionality rather than CSV-only MVP",()=>{
  const landing=read("apps/web/src/app/page.tsx");
  assert.match(landing,/MARKET PULSE|News High Impact/);
  assert.match(landing,/XAUUSD/);
  assert.match(landing,/BEI/);
  assert.match(landing,/WAIT/);
  assert.match(landing,/NEWS/);
  assert.doesNotMatch(landing,/LIVE FEED OFF|Unggah CSV OHLCV|Sinyal otomatis.*Belum diaktifkan/);
  assert.match(landing,/tidak ada janji profit/);
});

test("health endpoint never presents an unverified broker or investment signal as ready",()=>{
  const health=read("apps/web/src/app/api/health/route.ts");
  assert.match(health,/PROCESS_RESPONDING/);
  assert.match(health,/marketFeedsChecked:false/);
  assert.match(health,/brokerVerified:false/);
  assert.match(health,/tradeReady:false/);
  assert.match(health,/automaticOrders:false/);
  assert.doesNotMatch(health,/EODHD_API_TOKEN|SUPABASE_SERVICE_ROLE_KEY|order_send/);
});
