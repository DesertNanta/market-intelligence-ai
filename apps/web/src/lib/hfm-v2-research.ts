/** Read-only, local HFM V2-A research journal summary validation. */
export const HFM_RESEARCH_LOCAL_URL = "http://127.0.0.1:8765/v1/research";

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
    };
    lastEvent: null | {
      event: "OPEN" | "CLOSE" | "SKIP"; atUTC: string;
      side?: "BUY" | "SELL"; reason?: string; grossRBeforeFeesSwaps?: number;
    };
  };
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
        : pos.target < pos.entryReference && pos.entryReference < pos.stop))) return null;
  if ((p.opens > p.closes) !== (p.openPosition !== null) || p.opens - p.closes > 1) return null;
  const e = p.lastEvent === null ? null : record(p.lastEvent);
  if (p.lastEvent !== null && (!e || !validTime(e.atUTC) ||
      !["OPEN", "CLOSE", "SKIP"].includes(String(e.event)) ||
      (e.event === "CLOSE" && !finite(e.grossRBeforeFeesSwaps)))) return null;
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
    },
  };
}
