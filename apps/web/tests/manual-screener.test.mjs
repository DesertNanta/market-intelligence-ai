import test from "node:test";
import assert from "node:assert/strict";
import { parseMarketCsv, calculateIndicators } from "../src/lib/market-csv.ts";
import { evaluateTechnicalSnapshot } from "../src/lib/manual-screener.ts";

const start = Date.parse("2026-09-01T00:00:00Z");
const d = (i) => new Date(start + i * 86400_000).toISOString().slice(0, 10);

function candles(count, closeFn = (i) => 100 + i, { volume = true, skipIndex = -1 } = {}) {
  const header = volume
    ? "Date,Open,High,Low,Close,Volume"
    : "Date,Open,High,Low,Close";
  let offset = 0;
  const data = Array.from({ length: count }, (_, i) => {
    if (i === skipIndex) offset += 5;
    const close = closeFn(i);
    const prices = [d(i + offset), close, close + 1, close - 1, close];
    return (volume ? [...prices, 500 + i] : prices).join(",");
  });
  return parseMarketCsv(header + "\n" + data.join("\n"));
}

function scan(rows) {
  return evaluateTechnicalSnapshot(rows, calculateIndicators(rows));
}

test("reports deterministic descriptive UP regime for strictly rising candles", () => {
  const result = scan(candles(60));
  assert.equal(result.trend, "UP");
  assert.equal(result.momentum, "HIGH");
  assert.equal(result.candleCount, 60);
  assert.ok(result.ema20 > result.ema50);
  assert.equal(result.provenance, "USER_SUPPLIED_UNVERIFIED_CSV");
});

test("reports DOWN regime for strictly falling candles", () => {
  const result = scan(candles(60, (i) => 200 - i));
  assert.equal(result.trend, "DOWN");
  assert.equal(result.momentum, "LOW");
  assert.ok(result.ema20 < result.ema50);
});

test("flat candle prices never imply UP/DOWN or trade direction", () => {
  const result = scan(candles(60, () => 120));
  assert.equal(result.trend, "MIXED");
  assert.equal(result.momentum, "MID");
  assert.equal(result.rsi14, 50);
  assert.equal(result.changePercent, 0);
  assert.equal(result.atrPercent, 2 / 120 * 100);
});

test("short files explicitly classify trend as INSUFFICIENT", () => {
  const result = scan(candles(10));
  assert.equal(result.trend, "INSUFFICIENT");
  assert.equal(result.rsi14, null);
  assert.equal(result.ema50, null);
  assert.ok(result.observations.some((x) => x.includes("50 candle")));
});

test("two candles are sufficient to display data but not EMA and RSI", () => {
  const result = scan(candles(2));
  assert.equal(result.candleCount, 2);
  assert.equal(result.trend, "INSUFFICIENT");
  assert.equal(result.momentum, "INSUFFICIENT");
  assert.equal(result.atrPercent, null);
  assert.equal(result.expectedGapMinutes, 1440);
});

test("gap detector marks >3x median interval without declaring bad provider", () => {
  const result = scan(candles(60, (i) => 100 + i, { skipIndex: 15 }));
  assert.equal(result.gapCount, 1);
  assert.equal(result.expectedGapMinutes, 1440);
  assert.ok(result.observations.some((x) => x.includes("akhir pekan")));
});

test("every candle without volume is noted, not fabricated as zero", () => {
  const result = scan(candles(60, (i) => 100 + i, { volume: false }));
  assert.equal(result.missingVolumeCount, 60);
  assert.ok(result.observations.some((x) => x.includes("Volume tidak tersedia")));
});

test("good-format files still carry explicit unverifiable provenance", () => {
  const result = scan(candles(60));
  assert.equal(result.gapCount, 0);
  assert.equal(result.missingVolumeCount, 0);
  assert.ok(result.observations.some((x) => x.includes("belum diverifikasi")));
  assert.equal(result.provenance, "USER_SUPPLIED_UNVERIFIED_CSV");
});

test("latest close, UTC timestamp and change only derive from input", () => {
  const rows = candles(60, (i) => 100 + i);
  const result = scan(rows);
  assert.equal(result.latestClose, rows.at(-1).close);
  assert.equal(result.lastCandleTime, rows.at(-1).time);
  assert.equal(result.changePercent, (159 / 158 - 1) * 100);
});

test("rejects empty or single-candle input", () => {
  const one = candles(2);
  assert.throws(() => scan([]), /paling sedikit dua candle/);
  assert.throws(() => scan([one[0]]), /paling sedikit dua candle/);
});

test("rejects invalid unsorted and duplicate candle timestamps", () => {
  const original = candles(4);
  assert.throws(() => scan([original[1], original[0], original[2], original[3]]), /terurut/);
  assert.throws(() => scan([original[0], original[0]]), /unik/);
});

test("rejects close=0 as invalid even from malformed programmatic caller", () => {
  const original = candles(2);
  const bad = [...original.slice(0, 1), { ...original[1], close: 0 }];
  assert.throws(() => scan(bad), /positif/);
});

test("does not label a case with rising EMA but latest close below EMA20 as UP", () => {
  const original = candles(60);
  const last = original.at(-1);
  const close = 105;
  const modified = [
    ...original.slice(0, -1),
    { ...last, low: Math.min(last.low, close - 1), close },
  ];
  const result = scan(modified);
  assert.notEqual(result.trend, "UP");
});

test("does not suggest BUY/SELL or guarantee performance in descriptive output", () => {
  const result = scan(candles(60));
  const data = JSON.stringify(result);
  assert.doesNotMatch(data, /\b(BUY|SELL|WIN_RATE|GUARANTEED|TARGET_PRICE)\b/);
});
