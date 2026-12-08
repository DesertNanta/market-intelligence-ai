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


test("Phase 3 process evidence and zero paper sample remain research-only", () => {
  const base = fixture();
  const process = (status, processMatched, lockPresent) => ({
    status, processMatched, lockPresent, lastRecordedAtUTC: null,
  });
  const health = {
    mode: "WINDOWS_PROCESS_EVIDENCE_READ_ONLY", bridge: {status: "RESPONDING"},
    collector: {...process("PROCESS_MATCH", true, true),
      lastHeartbeatAtUTC: fixed, heartbeatStatus: "OK", heartbeatFresh: true},
    signal: process("PROCESS_MATCH", true, true),
    paper: process("NOT_OBSERVED", false, false),
    disclaimer: "Local process-name evidence only; NOT broker readiness.",
  };
  const analytics = {
    closedPositions: 0, wins: 0, losses: 0, flat: 0,
    winRatePct: null, averageGrossR: null, totalGrossR: 0,
    grossProfitFactor: null, maxDrawdownGrossR: 0,
    sampleSufficientForReview: false, recentClosed: [],
  };
  const validated = inspectHfmResearch({
    ...base, health, paper: {...base.paper, analytics},
  });
  assert.ok(validated);
  assert.equal(validated.health.collector.status, "PROCESS_MATCH");
  assert.equal(validated.paper.analytics.winRatePct, null);
  assert.equal(validated.paper.analytics.grossProfitFactor, null);
  assert.equal(validated.signal.BUY, 0);

  assert.equal(inspectHfmResearch({
    ...base, health: {...health, signal: process("PROCESS_MATCH", false, true)},
  }), null);
  assert.equal(inspectHfmResearch({
    ...base, paper: {...base.paper, analytics: {...analytics, closedPositions: 1}},
  }), null);
});

test("Phase 3 validates hypothetical closed trade series and rejects NaN", () => {
  const base = fixture();
  const analytics = {
    closedPositions: 1, wins: 1, losses: 0, flat: 0,
    winRatePct: 100, averageGrossR: 2.15, totalGrossR: 2.15,
    grossProfitFactor: null, maxDrawdownGrossR: 0,
    sampleSufficientForReview: false,
    recentClosed: [{
      closedAtUTC: fixed, side: "BUY", reason: "SAMPLED_TARGET_TOUCH",
      grossRBeforeFeesSwaps: 2.15, cumulativeGrossR: 2.15,
    }],
  };
  const withPaper = { ...base.paper, opens: 1, closes: 1, analytics,
    lastEvent: {event: "CLOSE", atUTC: fixed, grossRBeforeFeesSwaps: 2.15} };
  const parsed = inspectHfmResearch({...base, paper: withPaper});
  assert.ok(parsed);
  assert.equal(parsed.paper.analytics.totalGrossR, 2.15);
  assert.equal(parsed.paper.analytics.recentClosed.length, 1);
  assert.equal(inspectHfmResearch({
    ...base, paper: {...withPaper, analytics: {...analytics, totalGrossR: NaN}},
  }), null);
});

test("Phase 4 validates the first prospective BUY -> OPEN lifecycle", () => {
  const base = fixture();
  const observed = "2026-12-08T03:15:13.966123+00:00";
  const openedAt = "2026-12-08T03:15:16.182510+00:00";
  const candle = "2026-12-08T03:15:00+00:00";
  const lifecycle = {
    version: "HFM_V2A_SIGNAL_PAPER_LIFECYCLE_V1",
    paperInitialized: true, prospectiveCandidates: 1,
    excludedBeforePaperStart: 0,
    open: 1, closed: 0, skipped: 0, unprocessed: 0,
    recent: [{
      direction: "BUY", candleClosedAtUTC: candle, observedAtUTC: observed,
      state: "OPEN", actionAtUTC: openedAt, latencySeconds: 2.216,
      paperExitAtUTC: null, paperExitReason: null,
      simulatedGrossRBeforeFeesSwaps: null,
    }],
  };
  const paper = {...base.paper, opens: 1,
    openPosition: {
      tradeId: "redacted", side: "BUY", openedAtUTC: openedAt,
      entryReference: 3782.28, stop: 3766.89, target: 3813.06,
    },
    lastEvent: {event: "OPEN", atUTC: openedAt, side: "BUY"},
  };
  const input = {...base, paper, lifecycle};
  assert.equal(inspectHfmResearch(input)?.lifecycle?.open, 1);
  assert.equal(inspectHfmResearch(input)?.lifecycle?.recent[0].state, "OPEN");

  assert.equal(inspectHfmResearch({
    ...input, lifecycle: {...lifecycle, open: 0},
  }), null);
  assert.equal(inspectHfmResearch({
    ...input, lifecycle: {...lifecycle, recent: [
      {...lifecycle.recent[0], latencySeconds: -1},
    ]},
  }), null);
  assert.equal(inspectHfmResearch({
    ...input, lifecycle: {...lifecycle, recent: [
      {...lifecycle.recent[0], paperExitAtUTC: openedAt},
    ]},
  }), null);
});

test("Phase 4 candidate without paper event is unprocessed, not silently SKIPPED", () => {
  const base = fixture();
  const lifecycle = {
    version: "HFM_V2A_SIGNAL_PAPER_LIFECYCLE_V1",
    paperInitialized: true, prospectiveCandidates: 1,
    excludedBeforePaperStart: 0,
    open: 0, closed: 0, skipped: 0, unprocessed: 1,
    recent: [{
      direction: "SELL", candleClosedAtUTC: "2026-12-08T03:15:00+00:00",
      observedAtUTC: "2026-12-08T03:15:08+00:00",
      state: "UNPROCESSED", actionAtUTC: null, latencySeconds: null,
      paperExitAtUTC: null, paperExitReason: null,
      simulatedGrossRBeforeFeesSwaps: null,
    }],
  };
  assert.equal(inspectHfmResearch({...base, lifecycle})?.lifecycle?.unprocessed, 1);
  assert.equal(inspectHfmResearch({...base, lifecycle: {
    ...lifecycle, recent: [{...lifecycle.recent[0], state: "CLOSED"}],
  }}), null);
});

test("Phase 4.2 validates immutable paper OPEN deadline and initial-risk metadata", () => {
  const base = fixture();
  const openedAtUTC = "2026-12-08T03:15:16.182510+00:00";
  const current = {
    tradeId: "paper-open-test", side: "BUY", openedAtUTC,
    entryReference: 3782.28, stop: 3766.89, target: 3813.06,
    initialRiskPrice: 15.39, timeoutAtUTC: "2026-12-08T11:15:00+00:00",
  };
  const paper = {...base.paper, opens: 1, openPosition: current,
    lastEvent: {event: "OPEN", side: "BUY", atUTC: openedAtUTC}};
  const response = inspectHfmResearch({...base, paper});
  assert.ok(response);
  assert.equal(response.paper.openPosition.timeoutAtUTC, current.timeoutAtUTC);
  assert.ok(Math.abs(response.paper.openPosition.initialRiskPrice - 15.39) < 1e-10);
  for (const invalid of [
    {...current, initialRiskPrice: 15.8},
    {...current, initialRiskPrice: -1},
    {...current, timeoutAtUTC: "2026-12-08T03:00:00+00:00"},
    {...current, timeoutAtUTC: "invalid"},
  ]) {
    assert.equal(inspectHfmResearch({...base,
      paper: {...paper, openPosition: invalid}}), null);
  }
});

test("Phase 4.3 accepts queued second BUY and rejects contradictory process/position claims", () => {
  const base = fixture();
  const openedAtUTC = "2026-12-08T03:15:16.182510+00:00";
  const firstObserved = "2026-12-08T03:15:13.966123+00:00";
  const secondObserved = "2026-12-08T03:45:05+00:00";
  const deadline = "2026-12-08T11:15:00+00:00";
  const process = (status, matched, lock) => ({
    status, processMatched: matched, lockPresent: lock, lastRecordedAtUTC: null,
  });
  const health = {
    mode: "WINDOWS_PROCESS_EVIDENCE_READ_ONLY",
    bridge: {status: "RESPONDING"},
    collector: {...process("PROCESS_MATCH", true, true),
      lastHeartbeatAtUTC: firstObserved, heartbeatStatus: "OK", heartbeatFresh: true},
    signal: process("PROCESS_MATCH", true, true),
    paper: {...process("PROCESS_MATCH", true, true), lastRecordedAtUTC: openedAtUTC},
    disclaimer: "Read-only process name evidence.",
  };
  const recent = [
    {direction: "BUY", candleClosedAtUTC: "2026-12-08T03:15:00+00:00",
      observedAtUTC: firstObserved, state: "OPEN", actionAtUTC: openedAtUTC,
      latencySeconds: 2.216, paperExitAtUTC: null, paperExitReason: null,
      simulatedGrossRBeforeFeesSwaps: null},
    {direction: "BUY", candleClosedAtUTC: "2026-12-08T03:45:00+00:00",
      observedAtUTC: secondObserved, state: "UNPROCESSED", actionAtUTC: null,
      latencySeconds: null, paperExitAtUTC: null, paperExitReason: null,
      simulatedGrossRBeforeFeesSwaps: null},
  ];
  const lifecycle = {
    version: "HFM_V2A_SIGNAL_PAPER_LIFECYCLE_V1",
    paperInitialized: true, prospectiveCandidates: 2,
    excludedBeforePaperStart: 0, open: 1, closed: 0,
    skipped: 0, unprocessed: 1, recent,
  };
  const paper = {...base.paper, opens: 1,
    openPosition: {
      tradeId: "candidate-first", side: "BUY", openedAtUTC,
      entryReference: 3782.28, stop: 3766.89, target: 3813.06,
      initialRiskPrice: 15.39, timeoutAtUTC: deadline,
    },
    lastEvent: {event: "OPEN", side: "BUY", atUTC: openedAtUTC},
  };
  const reliability = {
    version: "HFM_V2A_PAPER_RELIABILITY_V1",
    mode: "READ_ONLY_JOURNAL_AND_PROCESS_EVIDENCE",
    status: "OBSERVING", paperProcessStatus: "PROCESS_MATCH",
    openPositionPresent: true, openDeadlineAtUTC: deadline,
    openDeadlineOverdueSeconds: null,
    unprocessedCandidates: 1, oldestUnprocessedAtUTC: secondObserved,
    oldestUnprocessedAgeSeconds: 1800, blockedByOpenPosition: true,
    flags: ["CANDIDATES_WAITING_DURING_OPEN"],
  };
  const input = {...base, health, lifecycle, reliability, paper,
    signal: {...base.signal, BUY: 2, WAIT: 0, total: 2,
      lastDecision: {direction: "BUY", reason: "V2A_CANDIDATE_RESEARCH_ONLY",
        candleClosedAtUTC: "2026-12-08T03:45:00+00:00",
        observedAtUTC: secondObserved}},
  };
  assert.equal(inspectHfmResearch(input)?.reliability?.blockedByOpenPosition, true);
  assert.equal(inspectHfmResearch(input)?.reliability?.unprocessedCandidates, 1);
  const invalid = [
    {...reliability, unprocessedCandidates: 2},
    {...reliability, openPositionPresent: false},
    {...reliability, paperProcessStatus: "NOT_OBSERVED"},
    {...reliability, openDeadlineAtUTC: "2026-12-08T12:00:00+00:00"},
    {...reliability, blockedByOpenPosition: false},
    {...reliability, flags: ["OPEN_PAST_DEADLINE"]},
    {...reliability, oldestUnprocessedAtUTC: null},
  ];
  for (const fake of invalid) {
    assert.equal(inspectHfmResearch({...input, reliability: fake}), null);
  }
});

test("Post-CLOSE audit validates sampled-quote exit arithmetic and rejects fabricated R", () => {
  const base = fixture();
  const openedAtUTC = "2026-12-08T03:15:16.182510+00:00";
  const closedAtUTC = "2026-12-08T03:30:00+00:00";
  const grossR = Math.round((3813.47 - 3782.28) / 15.39 * 1e6) / 1e6;
  const closed = {
    side: "BUY", openedAtUTC, closedAtUTC,
    holdingSeconds: (Date.parse(closedAtUTC) - Date.parse(openedAtUTC)) / 1000,
    entryReference: 3782.28, initialRiskPrice: 15.39,
    stop: 3766.89, target: 3813.06,
    exitQuoteObserved: 3813.50, exitPriceAssumed: 3813.47,
    reason: "SAMPLED_TARGET_TOUCH",
    grossRBeforeFeesSwaps: grossR, arithmeticVerified: true,
  };
  const exitAudit = {
    version: "HFM_V2A_PAPER_EXIT_AUDIT_V1",
    mode: "LOCAL_HASH_CHAINED_PAPER_EVENTS_READ_ONLY",
    closedPositions: 1, arithmeticVerifiedCloses: 1,
    insufficientEvidenceCloses: 0,
    reasonCounts: {
      SAMPLED_STOP_TOUCH: 0, SAMPLED_TARGET_TOUCH: 1,
      MAX_32_M15_ELAPSED: 0,
    },
    recent: [closed],
  };
  const paper = {...base.paper, opens: 1, closes: 1,
    lastEvent: {event: "CLOSE", atUTC: closedAtUTC,
      reason: "SAMPLED_TARGET_TOUCH", grossRBeforeFeesSwaps: grossR},
  };
  const value = {...base, paper, exitAudit};
  assert.equal(inspectHfmResearch(value)?.exitAudit?.arithmeticVerifiedCloses, 1);
  assert.equal(inspectHfmResearch(value)?.exitAudit?.recent[0].exitPriceAssumed, 3813.47);
  for (const fake of [
    {...exitAudit, closedPositions: 2},
    {...exitAudit, arithmeticVerifiedCloses: 0},
    {...exitAudit, recent: [{...closed, grossRBeforeFeesSwaps: 9}]},
    {...exitAudit, recent: [{...closed, exitQuoteObserved: 3800}]},
    {...exitAudit, recent: [{...closed, exitPriceAssumed: 3814}]},
    {...exitAudit, recent: [{...closed, exitPriceAssumed: null}]},
    {...exitAudit, recent: [{...closed, reason: "FAKE_EXIT"}]},
    {...exitAudit, recent: [{...closed, holdingSeconds: -30}]},
  ]) {
    assert.equal(inspectHfmResearch({...value, exitAudit: fake}), null);
  }
});

test("Post-CLOSE audit with zero paper closes never invents exit prices or wins", () => {
  const base = fixture();
  const exitAudit = {
    version: "HFM_V2A_PAPER_EXIT_AUDIT_V1",
    mode: "LOCAL_HASH_CHAINED_PAPER_EVENTS_READ_ONLY",
    closedPositions: 0, arithmeticVerifiedCloses: 0,
    insufficientEvidenceCloses: 0,
    reasonCounts: {SAMPLED_STOP_TOUCH: 0, SAMPLED_TARGET_TOUCH: 0,
      MAX_32_M15_ELAPSED: 0},
    recent: [],
  };
  assert.equal(inspectHfmResearch({...base, exitAudit})?.exitAudit?.closedPositions, 0);
  assert.equal(inspectHfmResearch({...base, exitAudit: {
    ...exitAudit, reasonCounts: {...exitAudit.reasonCounts, SAMPLED_STOP_TOUCH: 1},
  }}), null);
});
