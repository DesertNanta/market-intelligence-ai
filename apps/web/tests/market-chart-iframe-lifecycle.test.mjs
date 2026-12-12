import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const screener=readFileSync(new URL("../src/components/automatic-buy-discovery.tsx",import.meta.url),"utf8");
const chart=readFileSync(new URL("../src/components/market-streaming-chart.tsx",import.meta.url),"utf8");

test("Decision Desk does not auto-select a TradingView iframe when the screener loads",()=>{
  assert.match(screener,/const \[selected,setSelected\]=useState<string\|null>\(null\)/);
  assert.match(screener,/setSelected\(current=>current&&body\.data!\.candidates\.some\(x=>x\.symbol===current\)\s*\?current:null\)/);
  assert.doesNotMatch(screener,/setSelected\([\s\S]{0,150}body\.data!\.(?:topBuys|candidates)\[0\]/);
  assert.match(screener,/onClick=\{\(\)=>setSelected\(item\.symbol\)\}/);
  assert.match(screener,/\{selected&&\(\s*<div[^>]+>\s*<MarketStreamingChart/);
});

test("external TradingView loader postpones injection until Strict Mode replay can be cancelled",()=>{
  assert.match(chart,/const timer=window\.setTimeout\(\(\)=>\{/);
  assert.match(chart,/if\(!holder\.isConnected\)return;/);
  assert.match(chart,/window\.clearTimeout\(timer\)/);
  assert.match(chart,/script\.src="https:\/\/s3\.tradingview\.com\/external-embedding\/embed-widget-advanced-chart\.js"/);
  assert.match(chart,/holder\.append\(outer\);\s*\},0\);/);
});
