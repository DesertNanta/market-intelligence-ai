import test from "node:test";
import assert from "node:assert/strict";
import {
  goldWidgetIntervals,
  goldTechnicalSymbol,
  goldTechnicalWidgetScript,
  technicalGoldWidgetOptions,
} from "../src/lib/gold-technical-widget.ts";

test("Gold technical widget uses a single trusted TradingView OANDA spot symbol, not PAXG or futures",()=>{
  assert.equal(goldTechnicalSymbol,"OANDA:XAUUSD");
  assert.equal(goldTechnicalWidgetScript,
    "https://s3.tradingview.com/external-embedding/embed-widget-technical-analysis.js");
  assert.ok(!goldTechnicalWidgetScript.includes("api_token"));
  assert.ok(!goldTechnicalWidgetScript.includes("javascript:"));
});

test("widget supports 15m, 1h, 4h and daily ratings without needing EODHD token",()=>{
  assert.deepEqual(goldWidgetIntervals.map(x=>x.value),["15m","1h","4h","1D"]);
  for(const {value} of goldWidgetIntervals){
    const options=technicalGoldWidgetOptions(value);
    assert.equal(options.symbol,"OANDA:XAUUSD");
    assert.equal(options.interval,value);
    assert.equal(options.colorTheme,"dark");
    assert.equal(options.showIntervalTabs,false);
    assert.equal(options.isTransparent,true);
    assert.ok(!("api_token" in options));
    assert.ok(!("entry" in options));
    assert.ok(!("stopLoss" in options));
    assert.ok(!("tradeRecommendation" in options));
  }
});

test("invalid iframe interval is rejected before external widget script can be configured",()=>{
  for(const invalid of ["1s","1W","all","1D;script",null,undefined,{},0]){
    assert.throws(()=>technicalGoldWidgetOptions(invalid),/Timeframe/);
  }
});

test("widget output does not promise real-time prices, order placement or a synthetic numeric signal",()=>{
  const text=JSON.stringify(technicalGoldWidgetOptions("1h"));
  assert.ok(!/BUY_NOW|SELL_NOW|estimatedWinProbability|takeProfit|brokerToken/i.test(text));
});
