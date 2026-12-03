import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateCalendarWeeks, inspectCandleQuality, toChartBars,
} from "../src/lib/eod-chart-quality.ts";

const candle = (date, o, h, l, c, volume=100) => ({
  time: date + "T00:00:00.000Z",
  epoch: Date.parse(date + "T00:00:00.000Z"),
  open: o, high: h, low: l, close: c, volume,
});

test("weekly combines daily OHLC with first open and last close", () => {
  const data = [
    candle("2026-11-30", 100, 107, 98, 104, 50),
    candle("2026-12-01", 104, 110, 100, 106, 60),
    candle("2026-12-02", 106, 108, 95, 96, 70),
    candle("2026-12-07", 98, 111, 97, 110, 80),
  ];
  const w = aggregateCalendarWeeks(data, new Date("2026-12-03T10:00:00Z"));
  assert.equal(w.length, 2);
  assert.deepEqual(w[0], {
    date: "2026-11-30",
    lastSessionDate: "2026-12-02",
    open: 100, high: 110, low: 95, close: 96,
    volume: 180, sessions: 3, currentCalendarWeek: true,
  });
  assert.equal(w[1].date, "2026-12-07");
  assert.equal(w[1].sessions, 1);
});

test("calendar-week boundaries work across New Year", () => {
  const data = [
    candle("2026-12-31", 101, 104, 99, 103),
    candle("2027-01-01", 103, 106, 102, 104),
    candle("2027-01-04", 104, 108, 100, 107),
  ];
  const w = aggregateCalendarWeeks(data, new Date("2027-01-05T12:00:00Z"));
  assert.deepEqual(w.map(x => x.date), ["2026-12-28", "2027-01-04"]);
  assert.equal(w[0].sessions, 2);
  assert.equal(w[0].currentCalendarWeek, false);
  assert.equal(w[1].currentCalendarWeek, true);
});

test("missing daily volume yields unknown weekly volume, never fake zero", () => {
  const data = [
    candle("2026-11-30", 100, 105, 95, 100, null),
    candle("2026-12-01", 101, 105, 95, 100, 500),
  ];
  const w = aggregateCalendarWeeks(data);
  assert.equal(w[0].volume, null);
});

test("daily chart is a read-only projection of actual OHLC values", () => {
  const data = [
    candle("2026-11-30", 100, 110, 90, 101, 400),
    candle("2026-12-01", 101, 112, 91, 109, 600),
    candle("2026-12-02", 109, 114, 107, 110, 700),
  ];
  assert.deepEqual(toChartBars(data, 2), [
    { date: "2026-12-01", open: 101, high: 112, low: 91, close: 109, volume: 600 },
    { date: "2026-12-02", open: 109, high: 114, low: 107, close: 110, volume: 700 },
  ]);
  assert.equal(data.length, 3);
});

test("genuine sharp close move and opening gap are review flags not corrections", () => {
  const data = [
    candle("2026-11-30", 100, 110, 90, 100),
    candle("2026-12-01", 70, 75, 65, 70),
  ];
  const q = inspectCandleQuality(data);
  assert.equal(q.status, "REVIEW");
  assert.deepEqual(q.flags.map(x => x.code), ["LARGE_CLOSE_MOVE", "LARGE_OPEN_GAP"]);
  assert.equal(q.totalFlags, 2);
  assert.equal(data[1].close, 70);
});

test("weekend and short holiday gaps are not claimed to be missing candles", () => {
  const data = [
    candle("2026-11-27", 100, 105, 95, 100),
    candle("2026-11-30", 101, 106, 96, 102),
    candle("2026-12-07", 101, 106, 96, 102),
  ];
  const q = inspectCandleQuality(data);
  assert.equal(q.status, "NO_FLAGS");
  assert.equal(q.totalFlags, 0);
});

test("long calendar break flags for review without claiming a provider defect", () => {
  const data = [
    candle("2026-11-01", 100, 110, 90, 100),
    candle("2026-11-20", 100, 110, 90, 100),
  ];
  const q = inspectCandleQuality(data);
  assert.equal(q.flags[0].code, "LONG_CALENDAR_BREAK");
  assert.match(q.flags[0].detail, /mungkin/);
});

test("flat and zero-volume candle is flagged, not discarded", () => {
  const data = [
    candle("2026-11-30", 100, 100, 100, 100, 0),
    candle("2026-12-01", 100, 101, 99, 100, 100),
  ];
  const q = inspectCandleQuality(data);
  assert.equal(q.totalFlags, 1);
  assert.equal(q.flags[0].code, "FLAT_ZERO_VOLUME");
});

test("flags cap output at 20 but preserve full count", () => {
  const data = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const price = i % 2 ? 50 : 100;
    return candle(d, price, price, price, price, 0);
  });
  const q = inspectCandleQuality(data);
  assert.ok(q.totalFlags > 20);
  assert.equal(q.flags.length, 20);
  assert.equal(q.truncated, true);
});

test("unsorted or invalid bars are rejected without output", () => {
  const a = candle("2026-11-30", 100, 110, 90, 100);
  const b = candle("2026-12-01", 100, 110, 90, 102);
  assert.throws(() => aggregateCalendarWeeks([b, a]), /berurutan/);
  assert.throws(() => inspectCandleQuality([a, { ...b, high: 90 }]), /tidak valid/);
  assert.throws(() => toChartBars([a, a], 2), /berurutan/);
});

test("quality labels explicitly mark unadjusted daily basis", () => {
  const q = inspectCandleQuality([
    candle("2026-11-30", 100, 105, 95, 100),
    candle("2026-12-01", 101, 105, 95, 103),
  ]);
  assert.equal(q.basis, "UNADJUSTED_PROVIDER_EOD");
  assert.equal(q.status, "NO_FLAGS");
});
