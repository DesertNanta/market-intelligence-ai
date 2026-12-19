import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("Decision Desk opens with quick stock analysis and market pulse, with expensive screens optional",()=>{
  const desk=src("../src/app/workspace/desk/page.tsx");
  const quick=desk.indexOf("<MarketQuickActions/>");
  const pulse=desk.indexOf("<MarketEntryPulsePanel/>");
  const scan=desk.indexOf("<IdxScreenerLauncher/>");
  const hfm=desk.indexOf("<HfmMt5ReadOnlyPanel/>");
  assert.ok(quick>=0&&pulse>quick&&scan>pulse&&hfm>scan);
  assert.match(desk,/title="Decision Desk"/);
  assert.match(desk,/IdxScreenerLauncher/);
  assert.match(desk,/HFM MT5 lokal/);
  assert.doesNotMatch(desk,/<details[^>]+\sopen(?:[=\s>])/);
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
  assert.match(stock,/BUY BERSYARAT · EOD/);
  for(const label of ["Entry","Stop Loss","Take Profit 1","Take Profit 2"])
    assert.ok(stock.includes('["'+label+'",rupiah(p.'));
  assert.match(stock,/Detail fundamental, skor, dan kualitas data/);
  assert.match(stock,/Emiten belum lolos filter \(opsional\)/);
  assert.doesNotMatch(stock,/<details\s+open=/);
  assert.match(stock,/onClick=\{\(\)=>setSelected\(item\.symbol\)\}/);
});
test("asset-specific pages put minimal UI first; optional query opens ticker search",()=>{
  const gold=src("../src/app/workspace/gold/page.tsx");
  const stock=src("../src/app/workspace/stock/page.tsx");
  assert.ok(gold.indexOf("<CloudGoldSpotStrip/>")<gold.indexOf("<GoldIntradayRetestPanel/>"));
  assert.ok(gold.indexOf("<GoldIntradayRetestPanel/>")<gold.indexOf("<HfmMt5ReadOnlyPanel/>"));
  assert.match(gold,/Penelitian dan jurnal Gold lanjutan/);
  assert.ok(stock.indexOf("<AutomaticStockLookup initialQuery={initialQuery} />")<stock.indexOf("<IdxScreenerLauncher />"));
  assert.match(stock,/<IdxScreenerLauncher \/>/);
  const lazy=src("../src/components/idx-screener-launcher.tsx");
  assert.match(lazy,/active&&<div/);
  assert.match(lazy,/<AutomaticBuyDiscovery\/>/);
});
