import test from "node:test";
import assert from "node:assert/strict";
import { analyzeIdxEod } from "../src/lib/automatic-stock-analysis.ts";
import { analyzeSmcStructure } from "../src/lib/smc-research.ts";
import { evaluateResearchConfluence } from "../src/lib/research-confluence.ts";
import { inspectCandleQuality } from "../src/lib/eod-chart-quality.ts";
import { inspectEodSessionCoverage } from "../src/lib/eod-session-coverage.ts";

function sample({ volumeNull = false } = {}) {
  return Array.from({ length: 80 }, (_, i) => {
    const epoch = Date.UTC(2026, 8, 1 + i);
    const price = 100 + i / 2;
    return {
      time: new Date(epoch).toISOString(), epoch,
      open: price, high: price + 3, low: price - 3, close: price + 1,
      volume: volumeNull ? null : 1000 + i * 20,
    };
  });
}
function analyze(candles, now = new Date("2026-12-03T00:00:00Z"), qualityOverride=null) {
  const report = analyzeIdxEod("BBCA", "Bank Central Asia", candles, now);
  const structure = analyzeSmcStructure(candles, 2);
  const quality = qualityOverride ?? inspectCandleQuality(candles);
  const coverage = inspectEodSessionCoverage(candles);
  return evaluateResearchConfluence(report, structure, quality, coverage);
}

test("seven pillars are explicitly enumerated; missing fundamental and macro stay missing", () => {
  const result = analyze(sample());
  assert.equal(result.pillars.length, 7);
  assert.equal(result.action, "WAIT");
  assert.equal(result.forbiddenAsSignal, true);
  assert.equal(result.asset, "IDX_LONG_ONLY");
  assert.ok(result.observedPillars <= 5);
  assert.ok(result.scoreCoveragePct < 100);
  assert.equal(result.pillars.find(x => x.id === "fundamentals").exploratoryScore, null);
  assert.equal(result.pillars.find(x => x.id === "macro_news").status, "NOT_AVAILABLE");
  assert.ok(result.missingDomains.length >= 2);
});

test("research score is bounded and never called a probability or BUY recommendation", () => {
  const result = analyze(sample());
  assert.ok(result.observationalScore !== null && result.observationalScore >= 0 && result.observationalScore <= 100);
  assert.ok(result.pillars.filter(x => x.exploratoryScore !== null).every(x => x.exploratoryScore >= 0 && x.exploratoryScore <= 100));
  assert.equal(result.action, "WAIT");
});

test("freshness veto activates for stale EOD and remains WAIT", () => {
  const result = analyze(sample(), new Date("2027-01-10T00:00:00Z"));
  assert.ok(result.riskVeto.some(x => x.includes("7 hari")));
  assert.equal(result.action, "WAIT");
});

test("anomalous quality activates hard veto without inventing prices or new data", () => {
  const candles = sample();
  const quality = { ...inspectCandleQuality(candles), status: "REVIEW", totalFlags: 1 };
  const result = analyze(candles, new Date("2026-12-03T00:00:00Z"), quality);
  assert.ok(result.riskVeto.some(x => x.includes("anomali")));
  assert.equal(result.action, "WAIT");
});

test("null volume does not become a neutral fabricated pillar score", () => {
  const result = analyze(sample({ volumeNull: true }));
  const volume = result.pillars.find(x => x.id === "volume");
  assert.equal(volume.status, "NOT_AVAILABLE");
  assert.equal(volume.exploratoryScore, null);
  assert.equal(result.action, "WAIT");
});

test("missing market trading calendar is a warning, not automatically a confirmed provider defect", () => {
  const candles = sample().filter((_, i) => i !== 50);
  const result = analyze(candles);
  assert.ok(result.dataWarnings.some(x => x.includes("kalender resmi BEI")));
  assert.equal(result.action, "WAIT");
});
