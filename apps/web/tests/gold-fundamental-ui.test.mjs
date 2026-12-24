import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("fundamental analyst has separate on-demand official evidence with no MT5-order permission",()=>{
  const panel=read("../src/components/gold-fundamental-outlook-panel.tsx");
  const composite=read("../src/components/gold-news-bias-panel.tsx");
  const route=read("../src/app/api/macro/gold-fundamental/route.ts");
  assert.match(panel,/FINAL FUNDAMENTAL BIAS/);
  assert.match(panel,/Analisis news sekarang/);
  assert.match(panel,/assessOfficialGoldFundamental/);
  assert.match(panel,/result\.bias==="WAIT"\?"WAIT":result\.bias\+" BIAS"/);
  assert.match(composite,/<GoldFundamentalOutlookPanel calendar=\{calendar\} nowMs=\{nowMs\}\/\>/);
  assert.match(composite,/Bias teknikal dan skenario news/);
  assert.match(route,/supabase\.auth\.getUser\(\)/);
  assert.match(route,/tradeReady:false/);
  assert.match(panel,/Data resmi harian, bukan harga intraday/);
  assert.doesNotMatch(panel,/orderSend|placeOrder|sendOrder/);
});
test("macro is accessible independently of whether local HFM terminal is connected",()=>{
  const parent=read("../src/components/hfm-mt5-readonly-panel.tsx");
  assert.match(parent,/const newsCalendar=useHfmOfficialUsCalendar\(true\)/);
  assert.match(parent,/<GoldNewsBiasPanel calendar=\{newsCalendar\}/);
});
