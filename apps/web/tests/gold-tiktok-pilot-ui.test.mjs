import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("existing local HFM backtest can select independent TikTok pilot",()=>{
  const src=read("../src/components/hfm-gold-backtest-panel.tsx");
  assert.match(src,/runGoldTikTokPilotBacktest/);
  assert.match(src,/mode==="TIKTOK_PILOT"/);
  assert.match(src,/mode==="TIKTOK_PILOT"\?"sesi New York"/);
  assert.match(src,/parseHfmHistory\(raw\)/);
  assert.match(src,/source|Histori/i);
  assert.match(src,/pilot\\.summaries\\.map/);
  assert.match(src,/Unduh laporan pilot JSON/);
  assert.doesNotMatch(src,/orderSend|placeOrder|position_open/);
});
test("research pilot never promotes old main Gold order gate",()=>{
  const panel=read("../src/components/hfm-mt5-readonly-panel.tsx");
  assert.match(panel,/assessHfmGoldDisplayGate/);
  assert.doesNotMatch(panel,/runGoldTikTokPilotBacktest/);
});
