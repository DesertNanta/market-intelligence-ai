import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {classifyHfmHistoryFile} from "../src/lib/hfm-history-file-validation.ts";
const raw=new TextEncoder().encode('{"version":"HFM_MT5_HISTORY_V1"}');
test("correctly named and compressed HFM history is readable",()=>{
  assert.equal(classifyHfmHistoryFile("HFM_XAUUSDc_history_5years_repaired.json.gz",
    9993836,new Uint8Array([0x1f,0x8b,8,0])),"GZIP");
});
test("valid JSON can still be imported without compression",()=>{
  assert.equal(classifyHfmHistoryFile("history.json",128,raw),"JSON");
});
test("detects partial, oversized or fake gzip files before memory-intensive parsing",()=>{
  assert.throws(()=>classifyHfmHistoryFile(
    "HFM_XAUUSDc_history_5years.json.gz(1).partial",64697699,raw),/\.partial/);
  assert.throws(()=>classifyHfmHistoryFile(
    "history.json",64697699,raw),/50 MB/);
  assert.throws(()=>classifyHfmHistoryFile(
    "history.json.gz",9993836,raw),/bukan gzip/);
  assert.throws(()=>classifyHfmHistoryFile(
    "history.json",100,new Uint8Array([0x1f,0x8b,8,0])),/berupa gzip/);
  assert.throws(()=>classifyHfmHistoryFile(
    "history.json",40,new TextEncoder().encode("<html>")),/tidak diawali objek JSON/);
});
test("browser file reader validates bytes, keeps import local and unchanged HFM schema",()=>{
  const s=readFileSync(new URL("../src/components/hfm-gold-backtest-panel.tsx",import.meta.url),"utf8");
  assert.match(s,/classifyHfmHistoryFile\(historyFile.name,historyFile.size,bytes\)/);
  assert.match(s,/historyFile.stream\(\)\.pipeThrough\(new DecompressionStream\("gzip"\)\)/);
  assert.match(s,/parseHfmHistory\(raw\)/);
  assert.doesNotMatch(s,/orderSend|placeOrder|position_open/);
});
