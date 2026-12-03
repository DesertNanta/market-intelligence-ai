import test from "node:test";
import assert from "node:assert/strict";
import { evaluateStockQuality } from "../src/lib/stock-quality.ts";
import { parseStockFundamentals } from "../src/lib/stock-fundamentals.ts";

const now = new Date("2026-12-03T12:00:00Z");
const fundamentals = parseStockFundamentals({
  General: { Code: "BBCA", Sector: "Financial Services", UpdatedAt: "2026-12-01", IsDelisted: false },
  Highlights: {
    MostRecentQuarter: "2026-09-30", PERatio: 17.5, ReturnOnEquityTTM: .18,
    ProfitMargin: .24, EarningsShare: 130, MarketCapitalization: 1_000_000_000_000,
  },
}, "BBCA");
const technical = {
  symbol: "BBCA", close: 8000, candlesUsed: 250, lastTradeDateAgeDays: 1,
  staleByCalendarDays: false, trend: "UP", ema200: 7600, ema20: 7900, ema50: 7800,
  rsi14: 58, latestVolume: 4_000_000, averageVolume20: 3_000_000,
};
const quality = { status: "NO_FLAGS" };

test("valid fundamentals preserve auditable ROE, EPS and report date", () => {
  assert.equal(fundamentals.roePercent, 18);
  assert.equal(fundamentals.profitMarginPercent, 24);
  assert.equal(fundamentals.earningsPerShare, 130);
  assert.equal(fundamentals.recentQuarter, "2026-09-30");
  assert.throws(() => parseStockFundamentals({ General: { Code: "TLKM" }, Highlights: { PERatio: 12 } }, "BBCA"), /Ticker/);
});

test("only qualifying >Rp50 trend, volume and fundamental candidate gets WATCH_BUY", () => {
  const result = evaluateStockQuality(technical, fundamentals, quality, now);
  assert.equal(result.decision, "WATCH_BUY", result.checks.filter(x => !x.passed).map(x => x.name).join(", "));
  assert.equal(result.estimatedTurnoverIdr, 32_000_000_000);
  assert.equal(result.volumeRatio, 4/3);
});

test("Rp50 exactly does not satisfy >Rp50 and loss of trading data vetoes buy", () => {
  const price = evaluateStockQuality({ ...technical, close: 50 }, fundamentals, quality, now);
  assert.equal(price.decision, "NO_BUY");
  assert.equal(price.checks[0].passed, false);
  const noVolume = evaluateStockQuality({ ...technical, latestVolume: null }, fundamentals, quality, now);
  assert.equal(noVolume.decision, "INSUFFICIENT_DATA");
});

test("missing or old fundamentals cannot be passed off as good", () => {
  const missing = evaluateStockQuality(technical, null, quality, now);
  assert.equal(missing.decision, "INSUFFICIENT_DATA");
  const oldFundamental = { ...fundamentals, recentQuarter: "2023-03-31" };
  assert.equal(evaluateStockQuality(technical, oldFundamental, quality, now).decision, "NO_BUY");
  const badProfit = { ...fundamentals, earningsPerShare: -12 };
  assert.equal(evaluateStockQuality(technical, badProfit, quality, now).decision, "NO_BUY");
});

test("a candle anomaly or old market close blocks recommendation", () => {
  assert.equal(evaluateStockQuality(technical, fundamentals, { status: "REVIEW" }, now).decision, "NO_BUY");
  assert.equal(evaluateStockQuality({ ...technical, staleByCalendarDays: true }, fundamentals, quality, now).decision, "NO_BUY");
});
