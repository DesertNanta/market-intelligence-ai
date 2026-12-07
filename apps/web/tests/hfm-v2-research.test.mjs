import test from "node:test";
import assert from "node:assert/strict";
import { HFM_RESEARCH_LOCAL_URL, inspectHfmResearch } from "../src/lib/hfm-v2-research.ts";

const fixed = "2026-12-07T14:45:09.930790+00:00";

function fixture() {
  return {
    version: "HFM_V2_LOCAL_RESEARCH_DASHBOARD_V1",
    broker: "HFM", symbol: "XAUUSDc",
    source: "LOCAL_HFM_JSONL_ONLY", tradeReady: false,
    generatedAtUTC: "2026-12-07T14:45:12+00:00",
    forward: {
      initialized: true, freezeAtUTC: "2026-12-04T12:09:19.767837+00:00",
      m15Bars: 97, h1Bars: 23, lastCapturedAtUTC: "2026-12-07T14:30:00+00:00",
    },
    signal: {
      initialized: true, startedAtUTC: "2026-12-07T14:00:40.445251+00:00",
      total: 2, BUY: 0, SELL: 0, WAIT: 2,
      lastDecision: {
        direction: "WAIT", reason: "NO_M15_PULLBACK_RECLAIM",
        candleClosedAtUTC: "2026-12-07T14:45:00+00:00",
        observedAtUTC: fixed,
      },
    },
    paper: {
      initialized: true, startedAtUTC: "2026-12-07T15:00:00+00:00",
      opens: 0, closes: 0, skipped: 0,
      openPosition: null, lastEvent: null,
    },
  };
}

test("read-only HFM research URL remains fixed loopback path", () => {
  const url = new URL(HFM_RESEARCH_LOCAL_URL);
  assert.equal(url.origin, "http://127.0.0.1:8765");
  assert.equal(url.pathname, "/v1/research");
});

test("valid forward data and WAIT paper idle accepted, no invented BUY", () => {
  const result = inspectHfmResearch(fixture());
  assert.ok(result);
  assert.equal(result?.signal.lastDecision?.direction, "WAIT");
  assert.equal(result?.paper.openPosition, null);
  assert.equal(result?.signal.total, 2);
  assert.equal(result?.paper.opens, 0);
});

test("reject wrong broker/version/live readiness and incoherent counts", () => {
  for (const patch of [
    {broker: "OtherBroker"}, {symbol: "XAUUSD"},
    {tradeReady: true}, {source: "CLOUD"},
    {version: "UNVERIFIED"},
    {signal: {...fixture().signal, total: 200}},
    {paper: {...fixture().paper, opens: 0, closes: 1}},
  ]) {
    assert.equal(inspectHfmResearch({...fixture(), ...patch}), null, JSON.stringify(patch));
  }
});

test("do not accept invented LIVE trade price, NaN or malformed timestamps", () => {
  const base = fixture();
  const sample = {
    tradeId: "abcdef123", side: "BUY",
    openedAtUTC: fixed, entryReference: 3501.30,
    stop: 3483.80, target: 3536.30,
  };
  assert.ok(inspectHfmResearch({...base, paper: {
    ...base.paper, opens: 1, openPosition: sample, lastEvent: {
      event: "OPEN", atUTC: fixed, side: "BUY",
    },
  }}));
  for (const position of [
    {...sample, entryReference: Number.NaN},
    {...sample, stop: 3600},
    {...sample, openedAtUTC: "not-a-time"},
    {...sample, side: "HOLD"},
  ]) {
    assert.equal(inspectHfmResearch({...base, paper: {
      ...base.paper, opens: 1, openPosition: position,
    }}), null);
  }
});

test("reject decision timestamps before candle close and unknown direction", () => {
  const base = fixture();
  assert.equal(inspectHfmResearch({...base, signal: {
    ...base.signal, lastDecision: {
      ...base.signal.lastDecision, observedAtUTC: "2026-12-07T14:29:00+00:00",
    },
  }}), null);
  assert.equal(inspectHfmResearch({...base, signal: {
    ...base.signal, lastDecision: {
      ...base.signal.lastDecision, direction: "SELL_NOW",
    },
  }}), null);
});
