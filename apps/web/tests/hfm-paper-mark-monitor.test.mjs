import test from "node:test";
import assert from "node:assert/strict";
import { assessPaperPosition } from "../src/lib/hfm-paper-mark-monitor.ts";

const opened = "2026-12-08T03:15:16.182510+00:00";
const timeout = "2026-12-08T11:15:00+00:00";
const observed = "2026-12-08T03:31:17.000+00:00";
const now = new Date("2026-12-08T03:31:18.000+00:00");

function buy() {
  return {
    tradeId: "mock-candidate",
    side: "BUY",
    openedAtUTC: opened,
    entryReference: 3782.28,
    stop: 3766.89,
    target: 3813.06,
    initialRiskPrice: 15.39,
    timeoutAtUTC: timeout,
  };
}
function snapshot({bid=3785.53, ask=3785.94, status="LIVE",
  generatedAt=observed, tickAt=observed, broker="HFM"}={}) {
  return {
    version: "HFM_MT5_BRIDGE_V1",
    broker, platform: "MT5", symbol: "XAUUSDc",
    mode: "LOCAL_READ_ONLY", brokerVerified: true,
    status, generatedAt, warnings: [],
    quote: {
      bid, ask, spread: Number((ask-bid).toFixed(5)),
      tickAt, tickAgeSeconds:
        (new Date(generatedAt).getTime() - new Date(tickAt).getTime()) / 1000,
    },
    specification: {
      digits: 2, point: 0.01, tickSize: 0.01, stopsLevelPoints: 0,
      minimumStopDistancePrice: 0, contractSizePerLot: 1, volumeMin: 0.01,
      volumeStep: 0.01,
    },
    timeframes: {},
  };
}

test("Phase 4.2 BUY mark-to-quote uses observed BID, not ask or estimated entry", () => {
  const result = assessPaperPosition(buy(), snapshot(), now);
  assert.equal(result.status, "OBSERVED");
  assert.equal(result.quoteSide, "Bid");
  assert.equal(result.quotePrice, 3785.53);
  assert.ok(Math.abs(result.floatingMarkR - 3.25 / 15.39) < 1e-10);
  assert.ok(Math.abs(result.distanceToStopPrice - 18.64) < 0.0001);
  assert.ok(Math.abs(result.distanceToTargetPrice - 27.53) < 0.0001);
  assert.equal(result.priceLevelCrossed, false);
  assert.equal(result.secondsUntilTimeout, 7 * 3600 + 43 * 60 + 42);
  assert.equal(result.deadlineExceeded, false);
});

test("Phase 4.2 SELL mark uses ASK for potential exit, not Bid", () => {
  const pos = {
    ...buy(), side: "SELL", entryReference: 3782, stop: 3792,
    target: 3762, initialRiskPrice: 10,
  };
  const result = assessPaperPosition(pos, snapshot({bid: 3779.5, ask: 3780}), now);
  assert.equal(result.status, "OBSERVED");
  assert.equal(result.quoteSide, "Ask");
  assert.equal(result.quotePrice, 3780);
  assert.equal(result.floatingMarkR, 0.2);
  assert.equal(result.distanceToStopPrice, 12);
  assert.equal(result.distanceToTargetPrice, 18);
});

test("Phase 4.2 no position removes floating metrics and does not imply an order", () => {
  const result = assessPaperPosition(null, snapshot(), now);
  assert.equal(result.status, "NO_POSITION");
  assert.equal(result.floatingMarkR, null);
  assert.equal(result.quotePrice, null);
  assert.equal(result.timeoutAtUTC, null);
});

test("Phase 4.2 stale, clock-mismatched or broker-mismatched snapshots hide floating R", () => {
  const scenarios = [
    snapshot({status: "STALE"}),
    snapshot({status: "CLOCK_MISMATCH"}),
    snapshot({broker: "OtherBroker"}),
    snapshot({generatedAt: "2026-12-08T03:30:00.000+00:00"}),
    snapshot({tickAt: "2026-12-08T03:30:00.000+00:00"}),
    snapshot({bid: 0, ask: 3785.94}),
    snapshot({bid: 3786, ask: 3785}),
  ];
  for (const scenario of scenarios) {
    const result = assessPaperPosition(buy(), scenario, now);
    assert.equal(result.status, "WAIT_QUOTE");
    assert.equal(result.floatingMarkR, null);
    assert.equal(result.quotePrice, null);
  }
});

test("Phase 4.2 shows countdown expiry but never closes the paper journal itself", () => {
  const after = new Date("2026-12-08T11:20:00+00:00");
  const q = snapshot({
    generatedAt: "2026-12-08T11:19:59+00:00",
    tickAt: "2026-12-08T11:19:59+00:00",
    bid: 3815, ask: 3815.4,
  });
  const result = assessPaperPosition(buy(), q, after);
  assert.equal(result.deadlineExceeded, true);
  assert.equal(result.secondsUntilTimeout, 0);
  assert.equal(result.priceLevelCrossed, true);
  assert.equal(result.status, "OBSERVED");
});

test("Phase 4.2 without original deadline does not invent a timeout", () => {
  const p = buy();
  delete p.timeoutAtUTC;
  const result = assessPaperPosition(p, snapshot(), now);
  assert.equal(result.status, "OBSERVED");
  assert.equal(result.timeoutAtUTC, null);
  assert.equal(result.secondsUntilTimeout, null);
});
