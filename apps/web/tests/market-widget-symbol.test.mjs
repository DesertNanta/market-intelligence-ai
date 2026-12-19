import test from "node:test";
import assert from "node:assert/strict";
import {tradingViewSymbol} from "../src/lib/market-widget-symbol.ts";

test("Indonesian stock widget symbol mapping only accepts IDX tickers",()=>{
  assert.equal(tradingViewSymbol("IDX","BBCA"),"IDX:BBCA");
  assert.equal(tradingViewSymbol("IDX","bbri.jk"),"IDX:BBRI");
  assert.equal(tradingViewSymbol("IDX","TLKM.JK"),"IDX:TLKM");
  for(const malicious of [
    "../../x","BBCA;alert(1)","A","TOO-LONG-TICKER","IDX:BBCA",
    "OANDA:XAUUSD","<script>","", " ",
  ])assert.equal(tradingViewSymbol("IDX",malicious),null);
});

test("XAUUSD widget exclusively uses broker reference OANDA, not IDX or crypto-gold proxy",()=>{
  assert.equal(tradingViewSymbol("XAUUSD","XAUUSD"),"OANDA:XAUUSD");
  for(const symbol of ["XAUUSD.FOREX","PAXG","GC1!","GOLD","XAUUSD;alert(1)"]){
    assert.equal(tradingViewSymbol("XAUUSD",symbol),null);
  }
  assert.equal(tradingViewSymbol("FOREX","XAUUSD"),null);
});
