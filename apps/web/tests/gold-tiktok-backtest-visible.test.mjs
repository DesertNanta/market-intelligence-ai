import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(path)=>readFileSync(new URL(path,import.meta.url),"utf8");
test("Gold backtest is outside the gated MT5-only details",()=>{
  const source=read("../src/components/hfm-mt5-readonly-panel.tsx");
  const top=source.indexOf("<HfmGoldBacktestPanel enabled={enabled}/>");
  const gate=source.indexOf("{enabled&&(");
  const multi=source.indexOf("<GoldTikTokStrategiesPanel");
  const news=source.indexOf("<GoldNewsBiasPanel");
  assert.ok(top>0&&multi>0&&news>0&&gate>0);
  assert.ok(multi<top&&top<news&&top<gate);
  assert.equal(source.split("<HfmGoldBacktestPanel enabled={enabled}/>").length-1,1);
});
test("offline uploaded history enables pilot without local MT5 consent",()=>{
  const source=read("../src/components/hfm-gold-backtest-panel.tsx");
  assert.match(source,/if\(active\.current\|\|\(!enabled&&!historyFile\)\)return/);
  assert.match(source,/disabled=\{running\|\|\(!enabled&&!historyFile\)\}/);
  assert.match(source,/if\(historyFile\)/);
  assert.match(source,/parseHfmHistory\(raw\)/);
  assert.match(source,/Backtest tetap dapat dijalankan tanpa koneksi MT5 live/);
  assert.match(source,/TikTok · NY M15 ORB \+ M5 FVG \+ M30 BUY \(pilot\)/);
  assert.match(source,/runGoldTikTokPilotBacktest/);
  assert.doesNotMatch(source,/orderSend|placeOrder|position_open/);
});
