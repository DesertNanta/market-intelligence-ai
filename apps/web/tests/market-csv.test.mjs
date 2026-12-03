import test from "node:test";
import assert from "node:assert/strict";
import { parseMarketCsv, calculateIndicators } from "../src/lib/market-csv.ts";

const start = Date.parse("2026-11-01T00:00:00Z");
const date = (i) => new Date(start + i * 86400_000).toISOString().slice(0, 10);
const daily = (count, closeFn = (i) => 100 + i) =>
  "Date,Open,High,Low,Close,Volume\n" +
  Array.from({ length: count }, (_, i) => {
    const close = closeFn(i);
    return [date(i), close, close + 1, close - 1, close, 1000 + i].join(",");
  }).join("\n");

test("parses and UTC sorts user-provided OHLCV, no fabricated rows", () => {
  const source = daily(3);
  const rows = parseMarketCsv(source);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].close, 100);
  assert.equal(rows[2].time, "2026-11-03T00:00:00.000Z");
  assert.equal(rows[2].volume, 1002);
});

test("calculates SMA20 and EMA20 / EMA50 on constant data", () => {
  const c = parseMarketCsv(daily(60, () => 120));
  const out = calculateIndicators(c);
  assert.equal(out.sma20, 120);
  assert.equal(out.ema20, 120);
  assert.equal(out.ema50, 120);
  assert.equal(out.rsi14, 50);
  assert.equal(out.atr14, 2);
  assert.equal(out.lastChangePct, 0);
});

test("upward continuous close series gives RSI 100", () => {
  const rows = parseMarketCsv(daily(30));
  const result = calculateIndicators(rows);
  assert.equal(result.rsi14, 100);
  assert.ok(result.sma20 !== null && result.sma20 > 0);
});

test("insufficient candles use null metrics and no invented indicators", () => {
  const rows = parseMarketCsv(daily(3));
  const res = calculateIndicators(rows);
  assert.equal(res.sma20, null);
  assert.equal(res.ema20, null);
  assert.equal(res.ema50, null);
  assert.equal(res.rsi14, null);
  assert.equal(res.atr14, null);
});

test("supports semicolon delimiter with decimal commas and optional volume", () => {
  const rows = parseMarketCsv("Date;Open;High;Low;Close\n2026-11-01;100,5;110,5;90,5;101,5\n2026-11-02;101,5;111;91;102");
  assert.equal(rows[0].open, 100.5);
  assert.equal(rows[1].volume, null);
});

test("accepts timezone-aware intraday UTC offset", () => {
  const rows = parseMarketCsv("Date,Open,High,Low,Close\n2026-11-01T09:00:00+07:00,100,110,90,101\n2026-11-01T09:15:00+07:00,102,112,90,103");
  assert.equal(rows[0].time, "2026-11-01T02:00:00.000Z");
});

test("rejects invalid OHLC bounds", () => {
  const text = daily(2).replace("2026-11-02,101,102,100,101", "2026-11-02,101,99,100,101");
  assert.throws(() => parseMarketCsv(text), /Baris 3.*OHLC/);
});

test("rejects duplicate timestamps", () => {
  const text = daily(2).replace("2026-11-02", "2026-11-01");
  assert.throws(() => parseMarketCsv(text), /duplikat/);
});

test("rejects negative volume", () => {
  const text = daily(2).replace("1001", "-100");
  assert.throws(() => parseMarketCsv(text), /Volume negatif/);
});

test("rejects invalid or ambiguous local time and invalid dates", () => {
  for (const stamp of ["2026-11-01 09:00:00", "2026-02-30", "foo"]) {
    const text = daily(2).replace("2026-11-01", stamp);
    assert.throws(() => parseMarketCsv(text));
  }
});

test("rejects missing required header columns and empty files", () => {
  assert.throws(() => parseMarketCsv(""), /CSV kosong/);
  assert.throws(() => parseMarketCsv("Date,Open,Close\n2026-11-01,1,1\n2026-11-02,2,2"), /Header/);
});

test("rejects oversize input before parsing", () => {
  assert.throws(() => parseMarketCsv("X".repeat(3_000_001)), /3 MB/);
});

test("rejects 10,001 rows (10,000 max)", () => {
  // Repeats permitted here only to test row-count limit, which runs before timestamp validation.
  const text = "Date,Open,High,Low,Close\n" + Array(10001).fill("2026-11-01,100,110,90,100").join("\n");
  assert.throws(() => parseMarketCsv(text), /10.000/);
});
