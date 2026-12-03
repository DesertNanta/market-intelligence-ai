import test from "node:test";
import assert from "node:assert/strict";
import { analyzeIdxEod } from "../src/lib/automatic-stock-analysis.ts";

function candlesWithVolumes(volumes) {
  return volumes.map((volume, index) => {
    const date = new Date(Date.UTC(2026, 9, 1 + index));
    const time = date.toISOString();
    const price = 100 + index;
    return {
      time, epoch: date.getTime(), open: price, high: price + 3,
      low: price - 3, close: price + 1, volume,
    };
  });
}
const now = new Date("2026-12-03T00:00:00.000Z");
const analyze = (volumes) =>
  analyzeIdxEod("BBCA", "Bank Central Asia", candlesWithVolumes(volumes), now);

test("RVOL20 uses exactly the previous 20 sessions, excluding latest", () => {
  const volumes = [50, ...Array(20).fill(100), 300];
  const report = analyze(volumes);
  assert.equal(report.relativeVolume20, 3);
  assert.equal(report.averageVolume20, 110);
  assert.ok(report.summary.some((item) => item.includes("3.00×")));
});

test("RVOL20 needs 20 prior sessions and a known latest volume", () => {
  assert.equal(analyze([...Array(19).fill(100), 300]).relativeVolume20, null);
  assert.equal(analyze([...Array(20).fill(100), null]).relativeVolume20, null);
  assert.equal(analyze([...Array(19).fill(100), null, 300]).relativeVolume20, null);
});

test("RVOL20 returns null when reference volume is zero, without infinity", () => {
  const report = analyze([...Array(20).fill(0), 300]);
  assert.equal(report.relativeVolume20, null);
  assert.ok(report.summary.some((item) => item.includes("tidak tersedia")));
});

test("RVOL20 retains zero latest volume when reference is positive", () => {
  const report = analyze([...Array(20).fill(100), 0]);
  assert.equal(report.relativeVolume20, 0);
});
