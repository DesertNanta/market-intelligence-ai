import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("mobile view uses cloud quote API, not localhost MT5",()=>{
 const mobile=src("../src/components/mobile-cloud-gold-panel.tsx");
 assert.match(mobile,/fetch\("\/api\/cloud\/gold"/);
 assert.match(mobile,/document\.visibilityState==="visible"/);
 assert.match(mobile,/SPOT SEGAR/);
 assert.match(mobile,/Sinyal entry broker/);
 assert.match(mobile,/>WAIT</);
 assert.match(mobile,/MetaTrader 5 di HP/);
 assert.doesNotMatch(mobile,/HFM_MT5_LOCAL_URL|127\.0\.0\.1:8765|orderSend|position_open/);
});
test("PWA starts at authenticated mobile workspace and never caches signals",()=>{
 const manifest=src("../src/app/manifest.ts");
 assert.match(manifest,/start_url:"\/workspace\/mobile"/);
 assert.match(manifest,/display:"standalone"/);
 const layout=src("../src/app/layout.tsx");
 assert.match(layout,/manifest: "\/manifest\.webmanifest"/);
 const page=src("../src/app/workspace/mobile/page.tsx");
 assert.match(page,/MobileCloudResearchPanels/);
 assert.doesNotMatch(page,/MarketEntryPulsePanel|CloudGoldSpotStrip|GoldIntradayRetestPanel/);
 const shell=src("../src/components/workspace-shell.tsx");
 assert.match(shell,/href: "\/workspace\/mobile"/);
});
