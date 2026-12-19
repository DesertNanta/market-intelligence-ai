import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSmcStructure } from "../src/lib/smc-research.ts";

const rows = [
  [10, 7, 9], [12, 8, 11], [14, 10, 12], [13, 9, 11],
  [12, 8, 10], [13, 9, 12], [14, 10, 13], [15, 11, 15],
  [16, 12, 15], [14, 10, 13], [13, 9, 11], [12, 7, 7],
];
const make = (items) => items.map(([high, low, close], i) => {
  const epoch = Date.UTC(2026, 0, 1 + i);
  return { time: new Date(epoch).toISOString(), epoch, high, low,
    close, open: close, volume: 1000 };
});

test("fractals require N right-hand confirmation candles before any market-structure event", () => {
  const candles = make(rows);
  assert.deepEqual(analyzeSmcStructure(candles.slice(0, 4), 2).swings, []);
  const atFive = analyzeSmcStructure(candles.slice(0, 5), 2);
  assert.equal(atFive.swings.filter(x => x.side === "HIGH").length, 1);
  assert.equal(atFive.swings.find(x => x.side === "HIGH").pivotIndex, 2);
  assert.equal(atFive.swings.find(x => x.side === "HIGH").confirmedOn, candles[4].time.slice(0, 10));
  assert.equal(atFive.events.length, 0);
});

test("close above an earlier confirmed fractal produces BOS; opposite close produces CHOCH", () => {
  const report = analyzeSmcStructure(make(rows), 2);
  assert.ok(report.events.some(e => e.kind === "BOS" && e.direction === "BULLISH" && e.level === 14));
  assert.ok(report.events.some(e => e.kind === "CHOCH" && e.direction === "BEARISH" && e.level === 8));
  assert.equal(report.direction, "BEARISH");
  assert.equal(report.source, "DETERMINISTIC_EOD_UNADJUSTED");
});

test("wick crossing the fractal while closing below produces sweep not BOS", () => {
  const data = [...rows.slice(0, 7), [16, 11, 13]];
  const report = analyzeSmcStructure(make(data), 2);
  assert.ok(report.sweeps.some(x => x.side === "ABOVE_HIGH" && x.level === 14));
  assert.equal(report.events.filter(x => x.direction === "BULLISH").length, 0);
});

test("equal highs and lows are not strict fractals; no artificial direction", () => {
  const report = analyzeSmcStructure(make(Array.from({ length: 10 }, () => [105, 95, 100])), 3);
  assert.equal(report.swings.length, 0);
  assert.equal(report.events.length, 0);
  assert.equal(report.direction, "UNDETERMINED");
});

test("FVG requires 3-bar gap of at least half rolling ATR14, with historical-only status", () => {
  const neutral = Array.from({ length: 16 }, () => [102, 98, 100]);
  const report = analyzeSmcStructure(make([...neutral, [112, 110, 111]]), 2);
  assert.ok(report.fairValueGaps.some(g => g.side === "BULLISH" && g.lower === 102 && g.upper === 110));
  assert.ok(report.fairValueGaps.every(g => g.status === "HISTORICAL_UNVALIDATED"));
});

test("insufficient history cannot invent CHOCH/BOS/FVG", () => {
  const report = analyzeSmcStructure(make(rows.slice(0, 2)), 3);
  assert.deepEqual(report.swings, []);
  assert.deepEqual(report.fairValueGaps, []);
  assert.equal(report.direction, "UNDETERMINED");
});

test("SMC rejects invalid price or duplicated and unsorted timestamps", () => {
  const bars = make(rows);
  assert.throws(() => analyzeSmcStructure([bars[1], bars[0]]), /terurut/);
  assert.throws(() => analyzeSmcStructure([bars[0], bars[0]]), /terurut/);
  assert.throws(() => analyzeSmcStructure([{ ...bars[0], high: bars[0].low - 1 }]), /valid/);
});

test("SMC never mutates the vendor candles", () => {
  const bars = make(rows);
  const serialized = JSON.stringify(bars);
  analyzeSmcStructure(bars, 2);
  assert.equal(JSON.stringify(bars), serialized);
});
