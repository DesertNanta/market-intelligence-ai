/** Read-only, local HFM V2-A research journal summary validation. */
export const HFM_RESEARCH_LOCAL_URL = "http://127.0.0.1:8765/v1/research";

export type HfmPaperStats = {
  closedPositions: number; wins: number; losses: number; flat: number;
  winRatePct: number | null; averageGrossR: number | null;
  totalGrossR: number; grossProfitFactor: number | null;
  maxDrawdownGrossR: number; sampleSufficientForReview: boolean;
  recentClosed: Array<{
    closedAtUTC: string; side: "BUY" | "SELL"; reason: string;
    grossRBeforeFeesSwaps: number; cumulativeGrossR: number;
  }>;
};

export type HfmProcessHealth = {
  status: "PROCESS_MATCH" | "UNVERIFIED" | "NOT_OBSERVED" | "UNKNOWN";
  processMatched: boolean | null;
  lockPresent: boolean;
  lastRecordedAtUTC: string | null;
};

export type HfmResearchHealth = {
  mode: "WINDOWS_PROCESS_EVIDENCE_READ_ONLY";
  bridge: { status: "RESPONDING" };
  collector: HfmProcessHealth & {
    lastHeartbeatAtUTC: string | null;
    heartbeatStatus: "STARTING" | "OK" | "ERROR" | null;
    heartbeatFresh: boolean;
  };
  signal: HfmProcessHealth;
  paper: HfmProcessHealth;
  disclaimer: string;
};

export type HfmPaperLifecycle = {
  version: "HFM_V2A_SIGNAL_PAPER_LIFECYCLE_V1";
  paperInitialized: boolean;
  prospectiveCandidates: number;
  excludedBeforePaperStart: number;
  open: number; closed: number; skipped: number; unprocessed: number;
  recent: Array<{
    direction: "BUY" | "SELL";
    candleClosedAtUTC: string; observedAtUTC: string;
    state: "OPEN" | "CLOSED" | "SKIPPED" | "UNPROCESSED";
    actionAtUTC: string | null;
    latencySeconds: number | null;
    paperExitAtUTC: string | null;
    paperExitReason: string | null;
    simulatedGrossRBeforeFeesSwaps: number | null;
  }>;
};

export type HfmPaperReliability = {
  version: "HFM_V2A_PAPER_RELIABILITY_V1";
  mode: "READ_ONLY_JOURNAL_AND_PROCESS_EVIDENCE";
  status: "OBSERVING" | "ATTENTION" | "UNVERIFIED" | "UNINITIALIZED";
  paperProcessStatus: HfmProcessHealth["status"];
  openPositionPresent: boolean;
  openDeadlineAtUTC: string | null;
  openDeadlineOverdueSeconds: number | null;
  unprocessedCandidates: number;
  oldestUnprocessedAtUTC: string | null;
  oldestUnprocessedAgeSeconds: number | null;
  blockedByOpenPosition: boolean;
  flags: Array<
    "PAPER_PROCESS_NOT_OBSERVED" | "PAPER_PROCESS_UNVERIFIED" |
    "OPEN_PAST_DEADLINE" | "CANDIDATES_WAITING_DURING_OPEN" |
    "UNPROCESSED_WITHOUT_OPEN" | "NEW_CANDIDATES_PENDING"
  >;
};

export type HfmPaperExitAudit = {
  version: "HFM_V2A_PAPER_EXIT_AUDIT_V1";
  mode: "LOCAL_HASH_CHAINED_PAPER_EVENTS_READ_ONLY";
  closedPositions: number;
  arithmeticVerifiedCloses: number;
  insufficientEvidenceCloses: number;
  reasonCounts: Record<"SAMPLED_STOP_TOUCH" | "SAMPLED_TARGET_TOUCH" |
    "MAX_32_M15_ELAPSED", number>;
  recent: Array<{
    side: "BUY" | "SELL";
    openedAtUTC: string; closedAtUTC: string; holdingSeconds: number;
    entryReference: number; initialRiskPrice: number;
    stop: number; target: number;
    exitQuoteObserved: number | null; exitPriceAssumed: number | null;
    reason: "SAMPLED_STOP_TOUCH" | "SAMPLED_TARGET_TOUCH" | "MAX_32_M15_ELAPSED";
    grossRBeforeFeesSwaps: number;
    arithmeticVerified: boolean;
  }>;
};

export type HfmResearchView = {
  generatedAtUTC: string;
  forward: {
    initialized: boolean; freezeAtUTC: string | null;
    m15Bars: number; h1Bars: number; lastCapturedAtUTC: string | null;
  };
  signal: {
    initialized: boolean; startedAtUTC: string | null;
    total: number; BUY: number; SELL: number; WAIT: number;
    lastDecision: null | {
      direction: "BUY" | "SELL" | "WAIT";
      reason: string; candleClosedAtUTC: string; observedAtUTC: string;
    };
  };
  paper: {
    initialized: boolean; startedAtUTC: string | null;
    opens: number; closes: number; skipped: number;
    openPosition: null | {
      tradeId: string; side: "BUY" | "SELL";
      openedAtUTC: string; entryReference: number; stop: number; target: number;
      initialRiskPrice?: number; timeoutAtUTC?: string | null;
    };
    lastEvent: null | {
      event: "OPEN" | "CLOSE" | "SKIP"; atUTC: string;
      side?: "BUY" | "SELL"; reason?: string; grossRBeforeFeesSwaps?: number;
    };
    analytics?: HfmPaperStats;
  };
  health?: HfmResearchHealth;
  lifecycle?: HfmPaperLifecycle;
  reliability?: HfmPaperReliability;
  exitAudit?: HfmPaperExitAudit;
};

function record(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? v as Record<string, unknown> : null;
}
function validTime(t: unknown): t is string {
  return typeof t === "string" && t.length <= 42 &&
    Number.isFinite(Date.parse(t)) && /(?:Z|[+-]\d\d:\d\d)$/.test(t);
}
function maybeTime(t: unknown): t is string | null {
  return t === null || validTime(t);
}
function count(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}
function finite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
function direction(v: unknown): v is "BUY" | "SELL" | "WAIT" {
  return v === "BUY" || v === "SELL" || v === "WAIT";
}
function side(v: unknown): v is "BUY" | "SELL" {
  return v === "BUY" || v === "SELL";
}

const healthStates = ["PROCESS_MATCH", "UNVERIFIED", "NOT_OBSERVED", "UNKNOWN"];
function parseHealth(raw: unknown): HfmResearchHealth | null {
  const h = record(raw);
  if (!h || h.mode !== "WINDOWS_PROCESS_EVIDENCE_READ_ONLY" ||
      record(h.bridge)?.status !== "RESPONDING" ||
      typeof h.disclaimer !== "string" || h.disclaimer.length > 512) return null;
  function process(raw: unknown): HfmProcessHealth | null {
    const p = record(raw);
    if (!p || !healthStates.includes(String(p.status)) ||
        !(p.processMatched === null || typeof p.processMatched === "boolean") ||
        typeof p.lockPresent !== "boolean" ||
        !maybeTime(p.lastRecordedAtUTC)) return null;
    if ((p.status === "UNKNOWN") !== (p.processMatched === null) ||
        (p.status === "PROCESS_MATCH" &&
         (p.processMatched !== true || !p.lockPresent)) ||
        (p.status === "NOT_OBSERVED" && p.processMatched !== false) ||
        (p.status === "UNVERIFIED" && p.processMatched !== true)) return null;
    return {
      status: p.status as HfmProcessHealth["status"],
      processMatched: p.processMatched, lockPresent: p.lockPresent,
      lastRecordedAtUTC: p.lastRecordedAtUTC,
    };
  }
  const collector = process(h.collector);
  const signal = process(h.signal);
  const paper = process(h.paper);
  const col = record(h.collector);
  if (!collector || !signal || !paper || !col ||
      !maybeTime(col.lastHeartbeatAtUTC) ||
      !(col.heartbeatStatus === null ||
        ["STARTING","OK","ERROR"].includes(String(col.heartbeatStatus))) ||
      typeof col.heartbeatFresh !== "boolean" ||
      (col.heartbeatFresh && col.lastHeartbeatAtUTC === null)) return null;
  return {
    mode: "WINDOWS_PROCESS_EVIDENCE_READ_ONLY",
    bridge: {status: "RESPONDING"},
    collector: {...collector, lastHeartbeatAtUTC: col.lastHeartbeatAtUTC,
      heartbeatStatus: col.heartbeatStatus as HfmResearchHealth["collector"]["heartbeatStatus"],
      heartbeatFresh: col.heartbeatFresh},
    signal, paper, disclaimer: h.disclaimer,
  };
}

function parsePaperStats(raw: unknown): HfmPaperStats | null {
  const p = record(raw);
  if (!p || !count(p.closedPositions) || !count(p.wins) ||
      !count(p.losses) || !count(p.flat) ||
      p.closedPositions !== p.wins + p.losses + p.flat ||
      !(p.winRatePct === null || finite(p.winRatePct)) ||
      !(p.averageGrossR === null || finite(p.averageGrossR)) ||
      !(p.grossProfitFactor === null || finite(p.grossProfitFactor)) ||
      !finite(p.totalGrossR) || !finite(p.maxDrawdownGrossR) ||
      p.maxDrawdownGrossR < 0 ||
      typeof p.sampleSufficientForReview !== "boolean" ||
      p.sampleSufficientForReview !== (p.closedPositions >= 30) ||
      !Array.isArray(p.recentClosed) || p.recentClosed.length > 50 ||
      p.recentClosed.length > p.closedPositions ||
      (p.closedPositions === 0 &&
        (p.winRatePct !== null || p.averageGrossR !== null ||
         p.grossProfitFactor !== null || p.totalGrossR !== 0)) ||
      (p.closedPositions > 0 &&
        (p.winRatePct === null || p.averageGrossR === null)) ||
      (p.winRatePct !== null &&
        (p.winRatePct < 0 || p.winRatePct > 100)) ||
      (p.grossProfitFactor !== null && p.grossProfitFactor < 0)) return null;
  const points = [];
  for (const rawPoint of p.recentClosed) {
    const point = record(rawPoint);
    if (!point || !validTime(point.closedAtUTC) ||
        !side(point.side) || typeof point.reason !== "string" ||
        point.reason.length > 80 || !/^[A-Z0-9_]+$/.test(point.reason) ||
        !finite(point.grossRBeforeFeesSwaps) ||
        !finite(point.cumulativeGrossR)) return null;
    points.push({
      closedAtUTC: point.closedAtUTC, side: point.side, reason: point.reason,
      grossRBeforeFeesSwaps: point.grossRBeforeFeesSwaps,
      cumulativeGrossR: point.cumulativeGrossR,
    });
  }
  return {
    closedPositions: p.closedPositions, wins: p.wins, losses: p.losses, flat: p.flat,
    winRatePct: p.winRatePct, averageGrossR: p.averageGrossR,
    totalGrossR: p.totalGrossR, grossProfitFactor: p.grossProfitFactor,
    maxDrawdownGrossR: p.maxDrawdownGrossR,
    sampleSufficientForReview: p.sampleSufficientForReview,
    recentClosed: points,
  };
}

const lifecycleStates = ["OPEN", "CLOSED", "SKIPPED", "UNPROCESSED"];
function parseLifecycle(raw: unknown): HfmPaperLifecycle | null {
  const l = record(raw);
  if (!l || l.version !== "HFM_V2A_SIGNAL_PAPER_LIFECYCLE_V1" ||
      typeof l.paperInitialized !== "boolean" ||
      !count(l.prospectiveCandidates) || !count(l.excludedBeforePaperStart) ||
      !count(l.open) || !count(l.closed) || !count(l.skipped) ||
      !count(l.unprocessed) ||
      l.prospectiveCandidates !== l.open + l.closed + l.skipped + l.unprocessed ||
      l.open > 1 || !Array.isArray(l.recent) ||
      l.recent.length > 15 || l.recent.length > l.prospectiveCandidates) return null;
  const recent: HfmPaperLifecycle["recent"] = [];
  for (const item of l.recent) {
    const i = record(item);
    if (!i || !side(i.direction) ||
        !validTime(i.candleClosedAtUTC) || !validTime(i.observedAtUTC) ||
        !lifecycleStates.includes(String(i.state)) ||
        !maybeTime(i.actionAtUTC) ||
        !maybeTime(i.paperExitAtUTC) ||
        !(i.latencySeconds === null || (finite(i.latencySeconds) && i.latencySeconds >= 0)) ||
        !(i.paperExitReason === null ||
          (typeof i.paperExitReason === "string" &&
           /^[A-Z0-9_]{1,90}$/.test(i.paperExitReason))) ||
        !(i.simulatedGrossRBeforeFeesSwaps === null ||
          finite(i.simulatedGrossRBeforeFeesSwaps)) ||
        (i.state === "UNPROCESSED" &&
          (i.actionAtUTC !== null || i.latencySeconds !== null ||
           i.paperExitAtUTC !== null || i.paperExitReason !== null ||
           i.simulatedGrossRBeforeFeesSwaps !== null)) ||
        (i.state !== "UNPROCESSED" &&
          (i.actionAtUTC === null || i.latencySeconds === null)) ||
        (i.state === "CLOSED" &&
          (i.paperExitAtUTC === null || i.simulatedGrossRBeforeFeesSwaps === null)) ||
        (i.state !== "CLOSED" &&
          (i.paperExitAtUTC !== null || i.simulatedGrossRBeforeFeesSwaps !== null)) ||
        Date.parse(i.candleClosedAtUTC) > Date.parse(i.observedAtUTC) ||
        (i.actionAtUTC !== null &&
          Date.parse(i.actionAtUTC) < Date.parse(i.observedAtUTC)) ||
        (i.paperExitAtUTC !== null && i.actionAtUTC !== null &&
          Date.parse(i.paperExitAtUTC) <= Date.parse(i.actionAtUTC))) return null;
    recent.push({
      direction: i.direction, candleClosedAtUTC: i.candleClosedAtUTC,
      observedAtUTC: i.observedAtUTC,
      state: i.state as HfmPaperLifecycle["recent"][number]["state"],
      actionAtUTC: i.actionAtUTC, latencySeconds: i.latencySeconds,
      paperExitAtUTC: i.paperExitAtUTC, paperExitReason: i.paperExitReason,
      simulatedGrossRBeforeFeesSwaps: i.simulatedGrossRBeforeFeesSwaps,
    });
  }
  return {
    version: "HFM_V2A_SIGNAL_PAPER_LIFECYCLE_V1",
    paperInitialized: l.paperInitialized, prospectiveCandidates: l.prospectiveCandidates,
    excludedBeforePaperStart: l.excludedBeforePaperStart,
    open: l.open, closed: l.closed, skipped: l.skipped,
    unprocessed: l.unprocessed, recent,
  };
}

const paperReliabilityStatuses = [
  "OBSERVING", "ATTENTION", "UNVERIFIED", "UNINITIALIZED",
];
const paperReliabilityFlags = [
  "PAPER_PROCESS_NOT_OBSERVED", "PAPER_PROCESS_UNVERIFIED",
  "OPEN_PAST_DEADLINE", "CANDIDATES_WAITING_DURING_OPEN",
  "UNPROCESSED_WITHOUT_OPEN", "NEW_CANDIDATES_PENDING",
];
function parseReliability(raw: unknown): HfmPaperReliability | null {
  const r = record(raw);
  if (!r || r.version !== "HFM_V2A_PAPER_RELIABILITY_V1" ||
      r.mode !== "READ_ONLY_JOURNAL_AND_PROCESS_EVIDENCE" ||
      !paperReliabilityStatuses.includes(String(r.status)) ||
      !healthStates.includes(String(r.paperProcessStatus)) ||
      typeof r.openPositionPresent !== "boolean" ||
      !maybeTime(r.openDeadlineAtUTC) ||
      !(r.openDeadlineOverdueSeconds === null || count(r.openDeadlineOverdueSeconds)) ||
      !count(r.unprocessedCandidates) ||
      !maybeTime(r.oldestUnprocessedAtUTC) ||
      !(r.oldestUnprocessedAgeSeconds === null || count(r.oldestUnprocessedAgeSeconds)) ||
      typeof r.blockedByOpenPosition !== "boolean" ||
      !Array.isArray(r.flags) || r.flags.length > 6 ||
      !r.flags.every(f => paperReliabilityFlags.includes(String(f))) ||
      new Set(r.flags).size !== r.flags.length ||
      (r.unprocessedCandidates === 0) !== (r.oldestUnprocessedAtUTC === null) ||
      (r.unprocessedCandidates === 0) !== (r.oldestUnprocessedAgeSeconds === null) ||
      r.blockedByOpenPosition !== (r.openPositionPresent && r.unprocessedCandidates > 0) ||
      (r.openDeadlineAtUTC === null && r.openDeadlineOverdueSeconds !== null) ||
      (!r.openPositionPresent &&
        (r.openDeadlineAtUTC !== null || r.openDeadlineOverdueSeconds !== null)) ||
      r.flags.includes("OPEN_PAST_DEADLINE") !==
        (r.openDeadlineOverdueSeconds !== null) ||
      r.flags.includes("CANDIDATES_WAITING_DURING_OPEN") !==
        r.blockedByOpenPosition) return null;
  return {
    version: "HFM_V2A_PAPER_RELIABILITY_V1",
    mode: "READ_ONLY_JOURNAL_AND_PROCESS_EVIDENCE",
    status: r.status as HfmPaperReliability["status"],
    paperProcessStatus: r.paperProcessStatus as HfmProcessHealth["status"],
    openPositionPresent: r.openPositionPresent,
    openDeadlineAtUTC: r.openDeadlineAtUTC,
    openDeadlineOverdueSeconds: r.openDeadlineOverdueSeconds,
    unprocessedCandidates: r.unprocessedCandidates,
    oldestUnprocessedAtUTC: r.oldestUnprocessedAtUTC,
    oldestUnprocessedAgeSeconds: r.oldestUnprocessedAgeSeconds,
    blockedByOpenPosition: r.blockedByOpenPosition,
    flags: r.flags as HfmPaperReliability["flags"],
  };
}

const exitReasons = [
  "SAMPLED_STOP_TOUCH", "SAMPLED_TARGET_TOUCH", "MAX_32_M15_ELAPSED",
] as const;
function parsePaperExitAudit(raw: unknown): HfmPaperExitAudit | null {
  const a = record(raw);
  const rc = record(a?.reasonCounts);
  if (!a || a.version !== "HFM_V2A_PAPER_EXIT_AUDIT_V1" ||
      a.mode !== "LOCAL_HASH_CHAINED_PAPER_EVENTS_READ_ONLY" ||
      !count(a.closedPositions) || !count(a.arithmeticVerifiedCloses) ||
      !count(a.insufficientEvidenceCloses) ||
      a.closedPositions !== a.arithmeticVerifiedCloses + a.insufficientEvidenceCloses ||
      !rc || Object.keys(rc).sort().join(",") !== [...exitReasons].sort().join(",") ||
      !exitReasons.every(reason => count(rc[reason])) ||
      exitReasons.reduce((sum, reason) => sum + (rc[reason] as number), 0) !== a.closedPositions ||
      !Array.isArray(a.recent) || a.recent.length > 15 ||
      a.recent.length > a.closedPositions ||
      (a.closedPositions === 0 && a.recent.length !== 0)) return null;
  const recent: HfmPaperExitAudit["recent"] = [];
  let lastClosed = 0;
  for (const rawRow of a.recent) {
    const row = record(rawRow);
    if (!row || !side(row.side) ||
        !validTime(row.openedAtUTC) || !validTime(row.closedAtUTC) ||
        !finite(row.holdingSeconds) || row.holdingSeconds <= 0 ||
        Date.parse(row.closedAtUTC) <= Date.parse(row.openedAtUTC) ||
        Math.abs((Date.parse(row.closedAtUTC) - Date.parse(row.openedAtUTC)) / 1000
          - row.holdingSeconds) > 0.01 ||
        Date.parse(row.closedAtUTC) < lastClosed ||
        !finite(row.entryReference) || !finite(row.initialRiskPrice) ||
        !finite(row.stop) || !finite(row.target) ||
        row.initialRiskPrice <= 0 ||
        !(row.side === "BUY"
          ? row.stop > 0 && row.stop < row.entryReference && row.entryReference < row.target
          : row.target > 0 && row.target < row.entryReference && row.entryReference < row.stop) ||
        Math.abs(Math.abs(row.entryReference - row.stop) - row.initialRiskPrice) > 0.00001 ||
        !(row.exitQuoteObserved === null ||
          (finite(row.exitQuoteObserved) && row.exitQuoteObserved > 0)) ||
        !(row.exitPriceAssumed === null ||
          (finite(row.exitPriceAssumed) && row.exitPriceAssumed > 0)) ||
        (row.exitQuoteObserved === null) !== (row.exitPriceAssumed === null) ||
        !exitReasons.includes(row.reason as typeof exitReasons[number]) ||
        !finite(row.grossRBeforeFeesSwaps) ||
        typeof row.arithmeticVerified !== "boolean" ||
        (row.arithmeticVerified && row.exitQuoteObserved === null)) return null;
    if (row.exitPriceAssumed !== null && row.exitQuoteObserved !== null) {
      const expected = (row.side === "BUY"
        ? row.exitPriceAssumed - row.entryReference
        : row.entryReference - row.exitPriceAssumed) / row.initialRiskPrice;
      if (Math.abs(expected - row.grossRBeforeFeesSwaps) > 1.1e-6 ||
          (row.side === "BUY" && row.exitPriceAssumed > row.exitQuoteObserved + 1e-8) ||
          (row.side === "SELL" && row.exitPriceAssumed < row.exitQuoteObserved - 1e-8) ||
          (row.reason === "SAMPLED_STOP_TOUCH" &&
            !(row.side === "BUY"
              ? row.exitQuoteObserved <= row.stop : row.exitQuoteObserved >= row.stop)) ||
          (row.reason === "SAMPLED_TARGET_TOUCH" &&
            !(row.side === "BUY"
              ? row.exitQuoteObserved >= row.target : row.exitQuoteObserved <= row.target))) return null;
    }
    lastClosed = Date.parse(row.closedAtUTC);
    recent.push({
      side: row.side, openedAtUTC: row.openedAtUTC,
      closedAtUTC: row.closedAtUTC, holdingSeconds: row.holdingSeconds,
      entryReference: row.entryReference, initialRiskPrice: row.initialRiskPrice,
      stop: row.stop, target: row.target,
      exitQuoteObserved: row.exitQuoteObserved,
      exitPriceAssumed: row.exitPriceAssumed,
      reason: row.reason as HfmPaperExitAudit["recent"][number]["reason"],
      grossRBeforeFeesSwaps: row.grossRBeforeFeesSwaps,
      arithmeticVerified: row.arithmeticVerified,
    });
  }
  return {
    version: "HFM_V2A_PAPER_EXIT_AUDIT_V1",
    mode: "LOCAL_HASH_CHAINED_PAPER_EVENTS_READ_ONLY",
    closedPositions: a.closedPositions,
    arithmeticVerifiedCloses: a.arithmeticVerifiedCloses,
    insufficientEvidenceCloses: a.insufficientEvidenceCloses,
    reasonCounts: {
      SAMPLED_STOP_TOUCH: rc.SAMPLED_STOP_TOUCH as number,
      SAMPLED_TARGET_TOUCH: rc.SAMPLED_TARGET_TOUCH as number,
      MAX_32_M15_ELAPSED: rc.MAX_32_M15_ELAPSED as number,
    },
    recent,
  };
}

export function inspectHfmResearch(raw: unknown): HfmResearchView | null {
  const root = record(raw);
  if (!root || root.version !== "HFM_V2_LOCAL_RESEARCH_DASHBOARD_V1" ||
      root.source !== "LOCAL_HFM_JSONL_ONLY" || root.broker !== "HFM" ||
      root.symbol !== "XAUUSDc" || root.tradeReady !== false ||
      !validTime(root.generatedAtUTC)) return null;
  const f = record(root.forward);
  const s = record(root.signal);
  const p = record(root.paper);
  if (!f || !s || !p || typeof f.initialized !== "boolean" ||
      typeof s.initialized !== "boolean" || typeof p.initialized !== "boolean" ||
      !maybeTime(f.freezeAtUTC) || !maybeTime(f.lastCapturedAtUTC) ||
      !maybeTime(s.startedAtUTC) || !maybeTime(p.startedAtUTC) ||
      !count(f.m15Bars) || !count(f.h1Bars) || !count(s.total) ||
      !count(s.BUY) || !count(s.SELL) || !count(s.WAIT) ||
      !count(p.opens) || !count(p.closes) || !count(p.skipped) ||
      s.total !== s.BUY + s.SELL + s.WAIT || p.closes > p.opens ||
      (p.initialized && !s.initialized) || (s.initialized && !f.initialized)) return null;
  if (f.initialized !== (f.freezeAtUTC !== null) ||
      s.initialized !== (s.startedAtUTC !== null) ||
      p.initialized !== (p.startedAtUTC !== null)) return null;
  const d = s.lastDecision === null ? null : record(s.lastDecision);
  if (s.lastDecision !== null && (!d || !direction(d.direction) ||
      !validTime(d.candleClosedAtUTC) || !validTime(d.observedAtUTC) ||
      typeof d.reason !== "string" || !/^[A-Z0-9_]{1,90}$/.test(d.reason) ||
      Date.parse(d.observedAtUTC) < Date.parse(d.candleClosedAtUTC))) return null;
  if ((s.total === 0) !== (s.lastDecision === null)) return null;
  const pos = p.openPosition === null ? null : record(p.openPosition);
  if (p.openPosition !== null && (!pos || !side(pos.side) ||
      typeof pos.tradeId !== "string" || pos.tradeId.length > 64 ||
      !validTime(pos.openedAtUTC) || !finite(pos.entryReference) ||
      !finite(pos.stop) || !finite(pos.target) ||
      !(pos.side === "BUY"
        ? pos.stop < pos.entryReference && pos.entryReference < pos.target
        : pos.target < pos.entryReference && pos.entryReference < pos.stop) ||
      (pos.initialRiskPrice !== undefined &&
        (!finite(pos.initialRiskPrice) || pos.initialRiskPrice <= 0 ||
         Math.abs(pos.initialRiskPrice - Math.abs(pos.entryReference - pos.stop)) > 0.00001)) ||
      (pos.timeoutAtUTC !== undefined &&
        (!maybeTime(pos.timeoutAtUTC) ||
         (pos.timeoutAtUTC !== null &&
          Date.parse(pos.timeoutAtUTC) <= Date.parse(pos.openedAtUTC)))))) return null;
  if ((p.opens > p.closes) !== (p.openPosition !== null) || p.opens - p.closes > 1) return null;
  const e = p.lastEvent === null ? null : record(p.lastEvent);
  if (p.lastEvent !== null && (!e || !validTime(e.atUTC) ||
      !["OPEN", "CLOSE", "SKIP"].includes(String(e.event)) ||
      (e.event === "CLOSE" && !finite(e.grossRBeforeFeesSwaps)))) return null;
  const paperStats = p.analytics === undefined ? undefined : parsePaperStats(p.analytics);
  if (p.analytics !== undefined &&
      (!paperStats || paperStats.closedPositions !== p.closes)) return null;
  const health = root.health === undefined ? undefined : parseHealth(root.health);
  if (root.health !== undefined && !health) return null;
  const lifecycle = root.lifecycle === undefined ? undefined : parseLifecycle(root.lifecycle);
  if (root.lifecycle !== undefined && (!lifecycle ||
      lifecycle.open !== p.opens - p.closes ||
      lifecycle.closed !== p.closes || lifecycle.skipped !== p.skipped ||
      lifecycle.paperInitialized !== p.initialized)) return null;
  const reliability = root.reliability === undefined ? undefined : parseReliability(root.reliability);
  if (root.reliability !== undefined &&
      (!reliability || !lifecycle || !health ||
        reliability.openPositionPresent !== (p.openPosition !== null) ||
        reliability.unprocessedCandidates !== lifecycle.unprocessed ||
        reliability.paperProcessStatus !== health.paper.status ||
        reliability.openDeadlineAtUTC !== (pos?.timeoutAtUTC ?? null) ||
        (reliability.status === "UNINITIALIZED") !== (p.initialized === false))) return null;
  const exitAudit = root.exitAudit === undefined ? undefined : parsePaperExitAudit(root.exitAudit);
  if (root.exitAudit !== undefined &&
      (!exitAudit || exitAudit.closedPositions !== p.closes ||
       (paperStats !== undefined && exitAudit.closedPositions !== paperStats.closedPositions) ||
       (exitAudit.recent.length > 0 && e?.event === "CLOSE" &&
        exitAudit.recent.at(-1)?.closedAtUTC !== e.atUTC))) return null;
  return {
    generatedAtUTC: root.generatedAtUTC,
    forward: {
      initialized: f.initialized, freezeAtUTC: f.freezeAtUTC,
      m15Bars: f.m15Bars, h1Bars: f.h1Bars,
      lastCapturedAtUTC: f.lastCapturedAtUTC,
    },
    signal: {
      initialized: s.initialized, startedAtUTC: s.startedAtUTC, total: s.total,
      BUY: s.BUY, SELL: s.SELL, WAIT: s.WAIT,
      lastDecision: d as HfmResearchView["signal"]["lastDecision"],
    },
    paper: {
      initialized: p.initialized, startedAtUTC: p.startedAtUTC,
      opens: p.opens, closes: p.closes, skipped: p.skipped,
      openPosition: pos as HfmResearchView["paper"]["openPosition"],
      lastEvent: e as HfmResearchView["paper"]["lastEvent"],
      analytics: paperStats ?? undefined,
    },
    health: health ?? undefined,
    lifecycle: lifecycle ?? undefined,
    reliability: reliability ?? undefined,
    exitAudit: exitAudit ?? undefined,
  };
}
