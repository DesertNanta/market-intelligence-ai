import test from "node:test";
import assert from "node:assert/strict";
import { runIdxEmaBacktest } from "../src/lib/idx-eod-backtest.ts";
import { evaluateIdxEmaHoldout, simulatePassiveReference } from "../src/lib/idx-backtest-holdout.ts";

const fee = { startingCapitalIDR: 1_000_000, buyFeePercent: 0.15,
  sellFeePercent: 0.25, slippagePercent: 0.1 };
function series(closes) {
  return closes.map((close, i) => {
    const epoch = Date.UTC(2026, 0, 1 + i);
    const open = close + 2;
    return { date: new Date(epoch).toISOString().slice(0,10),
      open, high: Math.max(open,close) + 5, low: Math.min(open,close) - 5,
      close, volume: 1000 };
  });
}
const market = series([
  ...Array(65).fill(100), ...Array(30).fill(160), ...Array(30).fill(80),
  ...Array(25).fill(170), ...Array(30).fill(85), ...Array(35).fill(165),
]);

test("evaluation is a fixed chronological 70/30 partition with no mixed-session trade fills", () => {
  const review = evaluateIdxEmaHoldout(market, fee);
  assert.equal(review.status, "AVAILABLE");
  assert.equal(review.partition, "CHRONOLOGICAL_70_30_FIXED_NO_OPTIMIZATION");
  assert.equal(review.splitIndex, Math.floor(market.length * .7));
  assert.equal(review.inSample.lastDate, market[review.splitIndex-1].date);
  assert.equal(review.holdout.firstDate, market[review.splitIndex].date);
  assert.equal(review.holdout.tradingSessions, market.length-review.splitIndex);
  assert.equal(review.holdout.strategy.tradingStartDate, review.splitDate);
  assert.equal(review.holdout.strategy.warmupBarsUsed, review.splitIndex);
  for (const trade of review.holdout.strategy.trades) {
    assert.ok(trade.signalEntryDate >= review.holdout.firstDate);
    assert.ok(trade.executionEntryDate > trade.signalEntryDate);
    assert.ok(trade.executionExitDate > trade.signalExitDate);
  }
  assert.ok(review.holdout.strategy.equityCurve.every(p=>p.date >= review.holdout.firstDate));
  assert.equal(review.holdout.strategy.equityCurve.length,review.holdout.tradingSessions);
});

test("warmup bars cannot become filled trades or equity before holdout", () => {
  const split = Math.floor(market.length * .7);
  const result = runIdxEmaBacktest(market, fee, {tradingStartIndex:split});
  assert.equal(result.tradingStartDate, market[split].date);
  assert.equal(result.equityCurve[0].date, market[split].date);
  assert.ok(result.equityCurve.every(x=>x.date>=market[split].date));
  assert.ok(result.trades.every(x=>x.signalEntryDate>=market[split].date));
  assert.equal(result.equityCurve.at(-1).equityIDR, result.endingMarkedEquityIDR);
  assert.equal(result.equityCurve.at(-1).shares, result.openShares);
});

test("passive reference uses next open and identical buy fee/slippage/lot rule", () => {
  const idx = 110;
  const reference = simulatePassiveReference(market, fee, idx);
  const expectedPrice = market[idx+1].open * (1 + fee.slippagePercent/100);
  const expectedShares = Math.floor(fee.startingCapitalIDR /
    (100*expectedPrice*(1+fee.buyFeePercent/100)))*100;
  assert.equal(reference.simulatedEntryDate, market[idx+1].date);
  assert.equal(reference.referenceSignalDate, market[idx].date);
  assert.equal(reference.simulatedEntryPrice, expectedPrice);
  assert.equal(reference.shares, expectedShares);
  assert.equal(reference.shares%100, 0);
  const residual = fee.startingCapitalIDR -
    reference.shares*expectedPrice*(1+fee.buyFeePercent/100);
  assert.ok(Math.abs(reference.endingMarkedEquityIDR -
    (residual + reference.shares * market.at(-1).close))<1e-6);
});

test("cannot invent passive benchmark returns when capital cannot buy one lot", () => {
  const reference=simulatePassiveReference(market,{...fee,startingCapitalIDR:10},100);
  assert.equal(reference.status,"INSUFFICIENT_LOTS");
  assert.equal(reference.shares,0);
  assert.equal(reference.returnPct,null);
  const review=evaluateIdxEmaHoldout(market,{...fee,startingCapitalIDR:10});
  assert.equal(review.status,"AVAILABLE");
  assert.equal(review.holdout.strategyMinusPassivePctPoints,null);
});

test("under 130 historical candles cannot claim holdout validation", () => {
  const result=evaluateIdxEmaHoldout(market.slice(0,129),fee);
  assert.equal(result.status,"INSUFFICIENT");
  assert.equal(result.minimumRequired,130);
  assert.equal(result.partition,"CHRONOLOGICAL_70_30_FIXED_NO_OPTIMIZATION");
});

test("flat market has no fabricated crossover success or future forecast", () => {
  const flat=series(Array(150).fill(100));
  const result=evaluateIdxEmaHoldout(flat,fee);
  assert.equal(result.status,"AVAILABLE");
  assert.equal(result.inSample.strategy.closedTrades,0);
  assert.equal(result.holdout.strategy.closedTrades,0);
  assert.equal(result.holdout.strategy.winRatePct,null);
  assert.equal(result.holdout.strategy.totalReturnPct,0);
  assert.ok(result.caveats.some(x=>x.includes("bukan pengujian live")));
});

test("inputs cannot change and invalid warmup indexes fail closed", () => {
  const copy=JSON.stringify(market);
  evaluateIdxEmaHoldout(market,fee);
  assert.equal(JSON.stringify(market),copy);
  for(const index of [-1,1.5,49, market.length, NaN, Infinity]){
    assert.throws(()=>runIdxEmaBacktest(market,fee,{tradingStartIndex:index}),/Indeks awal/);
  }
  assert.throws(()=>simulatePassiveReference(market,fee,market.length-1),/Indeks pembanding/);
});

test("full-series backtest retains the original default results plus a valid equity trace", () => {
  const full = runIdxEmaBacktest(market,fee);
  const explicit = runIdxEmaBacktest(market,fee,{tradingStartIndex:0});
  assert.equal(full.totalReturnPct, explicit.totalReturnPct);
  assert.deepEqual(full.trades, explicit.trades);
  assert.equal(full.warmupBarsUsed,0);
  assert.equal(full.equityCurve.length,market.length);
  assert.equal(full.equityCurve[0].date,market[0].date);
  assert.equal(full.equityCurve.at(-1).equityIDR,full.endingMarkedEquityIDR);
});
