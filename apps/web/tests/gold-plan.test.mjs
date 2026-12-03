import test from "node:test";
import assert from "node:assert/strict";
import { parseGoldQuote, parseGoldIntraday, GoldFeedError } from "../src/lib/gold-feed.ts";
import { buildGoldPlan } from "../src/lib/gold-plan.ts";

const now = new Date("2026-12-03T12:04:00Z");
function candles(slope, amplitude=3) {
  const last = Date.parse("2026-12-03T12:00:00Z");
  return Array.from({ length: 80 }, (_, i) => {
    const epoch = last - (79 - i) * 300000;
    const close = 3772 + i * slope + amplitude * Math.sin(i * 0.9);
    return { epoch, time: new Date(epoch).toISOString(), open: close - .15,
      high: close + 1.1, low: close - 1.3, close, volume: null };
  });
}
function quote(price, age=65) {
  return parseGoldQuote({
    code: "XAUUSD.FOREX", timestamp: Math.floor(now.getTime() / 1000) - age,
    close: price,
  }, now);
}

test("XAUUSD quote is never treated as timeless number", () => {
  assert.equal(quote(3772).price, 3772);
  assert.equal(quote(3772).source, "EODHD_DELAYED_FOREX");
  assert.throws(() => parseGoldQuote({ code: "PAXG-USD", close: 3772, timestamp: 1796300000 }, now), GoldFeedError);
  assert.throws(() => parseGoldQuote({ code: "XAUUSD.FOREX", close: 0, timestamp: Math.floor(now.getTime()/1000)-60 }, now), GoldFeedError);
});

test("rejects corrupt timestamps and duplicate OHLC bars", () => {
  const sample = candles(.2).slice(0, 2).map((x) => ({
    timestamp: Math.floor(x.epoch/1000), open: x.open, high: x.high, low: x.low, close: x.close,
  }));
  assert.equal(parseGoldIntraday(sample, now).length, 2);
  assert.throws(() => parseGoldIntraday([sample[0], sample[0]], now), /duplikat/);
  assert.throws(() => parseGoldIntraday([{ ...sample[0], high: 1 }, sample[1]], now), /OHLC/);
});

test("bullish pullback BUY LIMIT prices must be below same fresh quote", () => {
  const bars = candles(.2);
  const q = quote(bars.at(-1).close + 0.2);
  const result = buildGoldPlan(q, bars, now);
  assert.equal(result.decision, "BUY_LIMIT", result.reason.join("; "));
  assert.equal(result.executable, false);
  assert.ok(result.entries[1] < result.entries[0]);
  assert.ok(result.entries[0] < q.price);
  assert.ok(result.stopLoss < result.entries[0]);
  assert.ok(result.takeProfit1 > result.entries[0]);
});

test("bearish pullback SELL LIMIT prices must be above same fresh quote", () => {
  const bars = candles(-.4);
  const q = quote(bars.at(-1).close - .2);
  const result = buildGoldPlan(q, bars, now);
  assert.equal(result.decision, "SELL_LIMIT", result.reason.join("; "));
  assert.ok(result.entries[1] > result.entries[0]);
  assert.ok(result.entries[0] > q.price);
  assert.ok(result.stopLoss > result.entries[0]);
  assert.ok(result.takeProfit1 < result.entries[0]);
});

test("stale 3418 anchor cannot create immediate trade at 3772", () => {
  const bars = candles(-.4);
  const old = quote(3418, 3600);
  const result = buildGoldPlan(old, bars, now);
  assert.equal(result.decision, "WAIT");
  assert.deepEqual(result.entries, []);
  const mismatched = buildGoldPlan(quote(3772), bars, now);
  assert.equal(mismatched.decision, "WAIT");
});

test("quote may be current but stale M5 candles still force WAIT", () => {
  const bars = candles(.2).map((x) => ({ ...x, epoch: x.epoch - 3_600_000, time: new Date(x.epoch - 3_600_000).toISOString() }));
  const result = buildGoldPlan(quote(3772), bars, now);
  assert.equal(result.decision, "WAIT");
  assert.match(result.reason.join(" "), /mutakhir/);
});

test("a fresh quote alone is insufficient without enough candles", () => {
  const result = buildGoldPlan(quote(3772), candles(.2).slice(-12), now);
  assert.equal(result.decision, "WAIT");
  assert.equal(result.entries.length, 0);
});
