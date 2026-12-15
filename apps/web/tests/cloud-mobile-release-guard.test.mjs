import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

const src=fileURLToPath(new URL("../src/",import.meta.url));
const required=[
  "app/workspace/gold/page.tsx",
  "app/workspace/mobile/page.tsx",
  "app/workspace/desk/page.tsx",
  "app/workspace/stock/page.tsx",
  "app/workspace/gold/news/page.tsx",
  "app/api/cloud/gold/route.ts",
  "app/api/macro/us-high-impact/route.ts",
  "app/api/market/gold/retest/route.ts",
  "app/api/market/discover/route.ts",
  "components/gold-tiktok-strategies-panel.tsx",
  "components/gold-core-cpi-news-lens-panel.tsx",
  "components/gold-fundamental-outlook-panel.tsx",
  "components/gold-daily-desk-panel.tsx",
  "components/hfm-entry-zone-radar-panel.tsx",
  "components/hfm-mt5-readonly-panel.tsx",
  "components/cloud-gold-watches-panel.tsx",
  "components/automatic-buy-discovery.tsx",
  "components/mobile-cloud-research-panels.tsx",
  "lib/cloud-gold-spot.ts",
  "lib/news-scenario.ts",
];
test("release preserves prior Gold, MT5, stocks, news and mobile subsystems",()=>{
  for(const path of required){
    assert.ok(existsSync(src+path),"Missing pre-existing or required feature: "+path);
  }
});
test("phone dashboard uses cloud providers, not a local HFM bridge",()=>{
  const page=readFileSync(src+"app/workspace/mobile/page.tsx","utf8");
  const panels=readFileSync(src+"components/mobile-cloud-research-panels.tsx","utf8");
  assert.match(page,/MarketEntryPulsePanel/);
  assert.match(page,/MobileCloudUtilitiesPanels/);
  assert.match(page,/MobileCloudResearchPanels/);
  assert.match(panels,/UsMacroNewsPanel/);
  assert.match(panels,/GoldHighImpactNewsAnalyzerPanel/);
  assert.match(panels,/GoldIntradayRetestPanel/);
  assert.match(panels,/AutomaticBuyDiscovery/);
  assert.doesNotMatch(page+panels,/http:\/\/127\.0\.0\.1|http:\/\/localhost/);
});
test("spot reference endpoint must never pretend to be broker order",()=>{
  const code=readFileSync(src+"app/api/cloud/gold/route.ts","utf8");
  assert.match(code,/hfmLiveAvailable:false/);
  assert.match(code,/executableSignal:"WAIT"/);
  assert.match(code,/tradeReady:false/);
  assert.match(code,/automaticOrders:false/);
});
