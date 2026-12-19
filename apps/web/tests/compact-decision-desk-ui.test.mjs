import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("Decision Desk has stock + news as main destinations with optional support screener",()=>{
  const desk=src("../src/app/workspace/desk/page.tsx");
  const quick=desk.indexOf("<MarketQuickActions/>");
  const scan=desk.indexOf("<IdxScreenerLauncher/>");
  assert.ok(quick>=0&&scan>quick);
  assert.match(desk,/News High Impact XAUUSD/);
  assert.match(desk,/title="Decision Desk"/);
  assert.doesNotMatch(desk,/MarketEntryPulsePanel|HfmMt5ReadOnlyPanel|HfmV2ForwardResearchPanel/);
});
test("Gold calm daily desk gates the legacy technical research and hides long details",()=>{
  const gold=src("../src/components/hfm-mt5-readonly-panel.tsx");
  const overview=src("../src/components/gold-daily-desk-panel.tsx");
  assert.match(gold,/<GoldDailyDeskPanel snapshot=\{data\} ready=\{ready\}/);
  assert.match(gold,/technicalReady=\{displayGate\.showLevels\} technical=\{technical\}/);
  assert.match(overview,/const active=technicalReady&&technical\.status==="TECHNICAL_SETUP"/);
  assert.match(overview,/active\?technical\.side\+" · RISET":"WAIT"/);
  assert.match(overview,/Entry siap dieksekusi/);
  assert.match(gold,/Detail strategi & zona teknikal/);
  assert.match(gold,/Backtest strategi & histori HFM/);
  assert.match(gold,/<HfmIntradayOpportunityPanel snapshot=/);
  assert.match(gold,/<HfmGoldChart snapshot=/);
  assert.doesNotMatch(gold,/<details[^>]+\sopen(?:[=\s>])/);
});
test("IDX cards show eligible topBuys with EOD date and Entry SL TP",()=>{
  const stock=src("../src/components/automatic-buy-discovery.tsx");
  assert.match(stock,/\{report\.topBuys\.map\(\(item\)=>/);
  assert.match(stock,/PANTAU BUY DI SUPPORT · EOD/);
  for(const label of ["Entry di support","Stop Loss","Take Profit 1","Take Profit 2"])
    assert.ok(stock.includes('["'+label+'",rupiah(p.'));
  assert.match(stock,/Detail fundamental, skor, dan kualitas data/);
  assert.match(stock,/Emiten belum lolos filter \(opsional\)/);
  assert.doesNotMatch(stock,/<details\s+open=/);
  assert.match(stock,/onClick=\{\(\)=>setSelected\(item\.symbol\)\}/);
});
test("stock lookup is first and Gold legacy page redirects to consolidated news",()=>{
  const gold=src("../src/app/workspace/gold/page.tsx");
  const stock=src("../src/app/workspace/stock/page.tsx");
  assert.match(gold,/redirect\("\/workspace\/gold\/news"\)/);
  assert.doesNotMatch(gold,/GoldIntradayRetestPanel|CloudGoldSpotStrip|HfmMt5ReadOnlyPanel/);
  assert.ok(stock.indexOf("<AutomaticStockLookup initialQuery={initialQuery} />")<
    stock.indexOf("<IdxScreenerLauncher />"));
  assert.match(stock,/<IdxScreenerLauncher \/>/);
  const lazy=src("../src/components/idx-screener-launcher.tsx");
  assert.match(lazy,/active&&<div/);
  assert.match(lazy,/<AutomaticBuyDiscovery\/>/);
});
