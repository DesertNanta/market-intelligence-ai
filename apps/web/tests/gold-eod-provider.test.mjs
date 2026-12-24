import test from "node:test";
import assert from "node:assert/strict";
import { fetchXauusdDailyCandles, MarketDataError } from "../src/lib/eodhd-provider.ts";
import { analyzeGoldEod } from "../src/lib/gold-eod-analysis.ts";

const rows = [
  { date: "2026-11-30", open: 4000, high: 4040, low: 3960, close: 4015, volume: "NA" },
  { date: "2026-12-01", open: 4015, high: 4060, low: 4000, close: 4040, volume: 300.567 },
  { date: "2026-12-02", open: 4040, high: 4090, low: 4030, close: 4075, volume: 0 },
];
const mock = payload => async (url, init) => {
  assert.equal(new URL(url).hostname, "eodhd.com");
  assert.ok(new URL(url).pathname.endsWith("/api/eod/XAUUSD.FOREX"));
  assert.equal(new URL(url).searchParams.get("api_token"), "test_token_not_real");
  assert.equal(new URL(url).searchParams.get("period"), "d");
  assert.equal(init.method, "GET");
  return new Response(JSON.stringify(payload), {
    status: 200, headers: { "content-type": "application/json" },
  });
};
const now = new Date("2026-12-03T10:00:00Z");

test("XAUUSD uses a fixed FOREX EOD symbol and never carries fictitious FX volume", async () => {
  const bars = await fetchXauusdDailyCandles("test_token_not_real", mock(rows), now);
  assert.equal(bars.length, 3);
  assert.equal(bars[2].close, 4075);
  assert.ok(bars.every(row => row.volume === null));
});

test("gold analysis retains explicit USD/troy-ounce provenance and no real-time claim", async () => {
  const candles = await fetchXauusdDailyCandles("test_token_not_real", mock(rows), now);
  const report = analyzeGoldEod(candles, now);
  assert.equal(report.symbol, "XAUUSD");
  assert.equal(report.providerSymbol, "XAUUSD.FOREX");
  assert.equal(report.source, "EODHD");
  assert.equal(report.unit, "USD_PER_TROY_OUNCE");
  assert.equal(report.instrument, "OTC_SPOT_GOLD_REFERENCE");
  assert.equal(report.isRealtime, false);
  assert.equal(report.volumeAvailable, false);
  assert.equal(report.close, 4075);
  assert.equal(report.previousClose, 4040);
  assert.equal(report.ema50, null);
  assert.ok(report.caveats.some(item => item.includes("PAXG")));
  assert.ok(report.caveats.some(item => item.includes("CPI/NFP/FOMC")));
});

test("gold analysis detects stale data and rejects future-dated EOD", () => {
  const candles = rows.map(row => {
    const epoch = Date.parse(row.date + "T00:00:00.000Z");
    return { time: new Date(epoch).toISOString(), epoch,
      open: row.open, high: row.high, low: row.low, close: row.close, volume: null };
  });
  assert.equal(analyzeGoldEod(candles, new Date("2026-12-25T00:00:00Z")).staleByCalendarDays, true);
  assert.throws(() => analyzeGoldEod(candles, new Date("2026-12-01T00:00:00Z")), /masa depan/);
  assert.throws(() => analyzeGoldEod(candles.slice(0, 1), now), /minimal dua/);
});

test("provider volume is ignored but malformed gold OHLC is rejected", async () => {
  const bad = [{ ...rows[0], low: 4050 }, rows[1]];
  await assert.rejects(() => fetchXauusdDailyCandles("test_token_not_real", mock(bad), now),
    error => error instanceof MarketDataError && error.code === "DATA_UNUSABLE");
});

test("future-provider bars and non-array responses fail closed; never emit mock quotes", async () => {
  await assert.rejects(() => fetchXauusdDailyCandles("test_token_not_real",
    mock([{...rows[0], date: "2027-01-01"}]), now),
    error => error instanceof MarketDataError && error.code === "DATA_UNUSABLE");
  await assert.rejects(() => fetchXauusdDailyCandles("test_token_not_real",
    mock({ error: "plan requires upgrade" }), now),
    error => error instanceof MarketDataError);
});

test("missing secret is rejected before any gold provider request", async () => {
  let called = false;
  await assert.rejects(() => fetchXauusdDailyCandles(undefined, async () => {
    called=true; throw new Error("must not call");
  }, now), e => e instanceof MarketDataError && e.code === "PROVIDER_NOT_CONFIGURED");
  assert.equal(called,false);
});
