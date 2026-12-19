import test from "node:test";
import assert from "node:assert/strict";
import { runIdxEmaBacktest } from "../src/lib/idx-eod-backtest.ts";

const costs = { startingCapitalIDR: 1_000_000, buyFeePercent: 0.15,
  sellFeePercent: 0.25, slippagePercent: 0.1 };
function series(closes) {
  return closes.map((close,i)=>{
    const epoch=Date.UTC(2026,0,1+i), open=close+2;
    return { date:new Date(epoch).toISOString().slice(0,10),
      open, high:Math.max(open,close)+5,low:Math.min(open,close)-5,
      close,volume:1000 };
  });
}
const cyclic = series([...Array(60).fill(100),...Array(25).fill(150),
  ...Array(35).fill(70),...Array(35).fill(150)]);

test("EMA cross is decided at daily close and filled no earlier than next daily open", () => {
  const result=runIdxEmaBacktest(cyclic,costs);
  assert.ok(result.closedTrades>=1);
  for(const trade of result.trades) {
    assert.ok(trade.executionEntryDate > trade.signalEntryDate);
    assert.ok(trade.executionExitDate > trade.signalExitDate);
    assert.ok(trade.executionExitDate > trade.executionEntryDate);
    const entryBar=cyclic.find(x=>x.date===trade.executionEntryDate);
    const exitBar=cyclic.find(x=>x.date===trade.executionExitDate);
    assert.equal(trade.entryPrice,entryBar.open*(1+costs.slippagePercent/100));
    assert.equal(trade.exitPrice,exitBar.open*(1-costs.slippagePercent/100));
    assert.equal(trade.shares%100,0);
  }
  assert.equal(result.asset,"IDX");
  assert.equal(result.marketData,"UNADJUSTED_EODHD_RESEARCH");
});

test("signal at final close is never filled without the next candle", () => {
  const bars=series([...Array(60).fill(100),150]);
  const output=runIdxEmaBacktest(bars,costs);
  assert.equal(output.unfilledEndOfSeriesSignal,"ENTER");
  assert.equal(output.closedTrades,0);
  assert.equal(output.openShares,0);
  assert.equal(output.endingCashIDR,1_000_000);
});

test("cannot buy fractional IDX lots or spend more cash than available", () => {
  const result=runIdxEmaBacktest(cyclic,{...costs,startingCapitalIDR:10_000});
  assert.ok(result.skippedEntriesForCapital>=1);
  assert.equal(result.openShares,0);
  assert.equal(result.closedTrades,0);
  assert.equal(result.endingCashIDR,10_000);
});

test("user-entered fees and slippage reduce net capital versus zero-cost simulation", () => {
  const without=runIdxEmaBacktest(cyclic,{...costs,buyFeePercent:0,sellFeePercent:0,slippagePercent:0});
  const withCost=runIdxEmaBacktest(cyclic,costs);
  assert.ok(withCost.endingMarkedEquityIDR < without.endingMarkedEquityIDR);
  assert.ok(withCost.trades[0].netPnlIDR < without.trades[0].netPnlIDR);
});

test("flat history generates no entries and no fake win probability", () => {
  const output=runIdxEmaBacktest(series(Array(100).fill(100)),costs);
  assert.equal(output.closedTrades,0);
  assert.equal(output.winRatePct,null);
  assert.equal(output.totalReturnPct,0);
  assert.equal(output.unfilledEndOfSeriesSignal,null);
});

test("rejects invalid fees, capital, missing candles, future-free but malformed OHLC", () => {
  const invalid=[
    {...costs,startingCapitalIDR:0},{...costs,startingCapitalIDR:NaN},
    {...costs,buyFeePercent:-1},{...costs,sellFeePercent:3},
    {...costs,slippagePercent:Infinity},
  ];
  for(const config of invalid)assert.throws(()=>runIdxEmaBacktest(cyclic,config));
  assert.throws(()=>runIdxEmaBacktest(cyclic.slice(0,30),costs),/60/);
  assert.throws(()=>runIdxEmaBacktest([...cyclic].reverse(),costs),/tidak valid/);
  assert.throws(()=>runIdxEmaBacktest([cyclic[0],cyclic[0],...cyclic.slice(2)],costs),/duplikat/);
  assert.throws(()=>runIdxEmaBacktest([{...cyclic[0],high:0},...cyclic.slice(1)],costs),/tidak valid/);
});

test("backtest is read-only and says fees/dividends/execution not fully modeled", () => {
  const input=JSON.stringify(cyclic);
  const result=runIdxEmaBacktest(cyclic,costs);
  assert.equal(JSON.stringify(cyclic),input);
  assert.ok(result.caveats.some(x=>x.includes("dividen")));
  assert.ok(result.caveats.some(x=>x.includes("slippage")));
  assert.ok(result.caveats.some(x=>x.includes("LONG")));
});
