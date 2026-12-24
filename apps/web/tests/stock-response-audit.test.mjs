import test from "node:test";
import assert from "node:assert/strict";
import { analyzeIdxEod } from "../src/lib/automatic-stock-analysis.ts";
import { auditStockResponse } from "../src/lib/stock-response-audit.ts";
import { toChartBars } from "../src/lib/eod-chart-quality.ts";

// Deterministic fixtures, not EODHD production prices.
const now = new Date("2026-12-03T00:00:00Z");
function fixture(symbol, base = 100, missingVolumeAt = -1) {
  const candles = Array.from({ length: 60 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 8, 1 + index));
    const p = base + index;
    return {
      time: date.toISOString(), epoch: date.valueOf(),
      open: p, high: p + 3, low: p - 3, close: p + 1,
      volume: index === missingVolumeAt ? null : 1000 + index * 10,
    };
  });
  const report = analyzeIdxEod(symbol, symbol, candles, now);
  const dailyBars = toChartBars(candles, 85);
  return { report, dailyBars };
}
const result = (audit, id) => audit.checks.find(check => check.id === id)?.status;

test("BBCA, BBRI and TLKM synthetic response snapshots pass internal recalculation", () => {
  for (const [ticker, base] of [["BBCA", 100], ["BBRI", 250], ["TLKM", 600]]) {
    const { report, dailyBars } = fixture(ticker, base);
    const audit = auditStockResponse(report, dailyBars);
    assert.equal(audit.status, "PASS", ticker);
    assert.equal(audit.scope, "INTERNAL_RESPONSE_CONSISTENCY_ONLY");
    assert.ok(audit.checks.every(check => check.status === "PASS"));
  }
});

test("modified EOD latest close and volume are marked for review", () => {
  const { report, dailyBars } = fixture("BBCA");
  const audit = auditStockResponse({ ...report, close: report.close + 1, latestVolume: 999 }, dailyBars);
  assert.equal(audit.status, "REVIEW");
  assert.equal(result(audit, "latest"), "REVIEW");
});

test("wrong RVOL denominator cannot pass mathematical audit", () => {
  const { report, dailyBars } = fixture("BBRI");
  const audit = auditStockResponse({ ...report, relativeVolume20: (report.relativeVolume20 ?? 1) + 1 }, dailyBars);
  assert.equal(result(audit, "rvol20"), "REVIEW");
});

test("mismatched displayed RVOL baseline is flagged", () => {
  const { report, dailyBars } = fixture("BBCA");
  const changed = { ...report, referenceVolume20: (report.referenceVolume20 ?? 0) + 100 };
  const audit = auditStockResponse(changed, dailyBars);
  assert.equal(audit.status, "REVIEW");
  assert.equal(result(audit, "reference_volume20"), "REVIEW");
});

test("wrong high-low context and look-ahead position are flagged", () => {
  const { report, dailyBars } = fixture("TLKM");
  const audit = auditStockResponse({ ...report, previousHigh20: report.previousHigh20 + 10, priceRangePosition: "ABOVE" }, dailyBars);
  assert.equal(result(audit, "prior_range"), "REVIEW");
});

test("missing volume is preserved as unknown and can still be consistent", () => {
  const { report, dailyBars } = fixture("BBCA", 100, 57);
  const audit = auditStockResponse(report, dailyBars);
  assert.equal(audit.status, "PASS");
  assert.equal(report.relativeVolume20, null);
  assert.equal(report.averageVolume20, null);
});

test("insufficient visible history is not mistaken for verified RVOL", () => {
  const { report, dailyBars } = fixture("BBCA");
  const audit = auditStockResponse(report, dailyBars.slice(-10));
  assert.equal(audit.status, "REVIEW");
  assert.equal(result(audit, "prior_range"), "REVIEW");
});

test("invalid, duplicate, or unsorted OHLC bars fail closed", () => {
  const { report, dailyBars } = fixture("BBCA");
  for (const corrupt of [
    [dailyBars[0], dailyBars[0], ...dailyBars.slice(2)],
    [...dailyBars].reverse(),
    dailyBars.map((bar, i) => i === 30 ? { ...bar, high: 0 } : bar),
  ]) {
    assert.equal(auditStockResponse(report, corrupt).status, "REVIEW");
  }
});

test("provenance mismatch is not mistaken for source validation", () => {
  const { report, dailyBars } = fixture("BBRI");
  const audit = auditStockResponse({ ...report, providerSymbol: "BBCA.JK" }, dailyBars);
  assert.equal(result(audit, "provenance"), "REVIEW");
});
