/**
 * Experimental HFM M5 opportunities: independent always-on LOCAL observer.
 * Reuses the exact browser TypeScript scanner (node --experimental-strip-types).
 * Observations are append-only, SHA256 chained, and NEVER used to place orders.
 *
 * The frozen V2-A signal/paper/forward journals are untouched.
 */
import {createServer} from "node:http";
import {readFileSync, existsSync, mkdirSync, openSync, writeSync, fsyncSync, closeSync} from "node:fs";
import {createHash} from "node:crypto";
import {dirname, join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {homedir} from "node:os";
import {scanHfmIntradayOpportunity} from "../src/lib/hfm-intraday-opportunity.ts";
import {outcomePath,verifiedOutcomeJournal,startOutcome,observeOutcomes,
  outcomeSummary} from "./hfm-intraday-quote-outcomes.mjs";

export const PORT = 8766;
export const HOST = "127.0.0.1";
export const VERSION = "HFM_INTRADAY_OBSERVER_V1";
export const JOURNAL_NAME = "m5_intraday_decisions_v1.jsonl";
export const JOURNAL_MAX_BYTES = 64 * 1024 * 1024;
export const FIRST_HASH = "0".repeat(64);
const ORIGINS = new Set([
  "http://localhost:3000", "http://127.0.0.1:3000",
  "https://market-intelligence-ai-ashnelmuhammad-5508.vercel.app",
]);
const PREVIEW_ORIGIN = /^https:\/\/market-intelligence-[a-z0-9]+-ashnelmuhammad-5508\.vercel\.app$/;

export function allowedOrigin(value) {
  return typeof value === "string" && (ORIGINS.has(value) || PREVIEW_ORIGIN.test(value));
}
export function dayWita(when) {
  if (!(when instanceof Date) || !Number.isFinite(when.valueOf())) throw Error("Invalid UTC clock");
  const fields = new Intl.DateTimeFormat("en-CA", {
    timeZone:"Asia/Makassar", day:"2-digit", month:"2-digit", year:"numeric",
  }).formatToParts(when);
  const part = name => fields.find(p => p.type === name)?.value;
  return [part("year"), part("month"), part("day")].join("-");
}
export function ledgerPath() {
  const base = process.env.LOCALAPPDATA ||
    join(homedir(), ".local", "share");
  return join(base, "MarketIntelligenceAI", "intraday", JOURNAL_NAME);
}
function hex256(s) {
  return createHash("sha256").update(s, "utf8").digest("hex");
}
export function verifiedJournal(file) {
  if (!existsSync(file)) return {rows:[], lastHash:FIRST_HASH};
  const raw = readFileSync(file);
  if (raw.length > JOURNAL_MAX_BYTES) throw Error("INTRADAY_JOURNAL_TOO_LARGE: review/rotate manually after backup");
  if (raw.length && raw.at(-1) !== 10) throw Error("INTRADAY_JOURNAL_PARTIAL_LINE: preserved, not auto-truncated");
  const rows = [];
  let lastHash = FIRST_HASH;
  let prevClosedMs = 0;
  for (const [i, line] of raw.toString("utf8").trimEnd().split("\n").entries()) {
    if (!line) continue;
    const row = JSON.parse(line);
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        row.version !== VERSION || row.prevHash !== lastHash ||
        row.hash !== hex256(JSON.stringify({...row, hash:undefined})) ||
        row.symbol !== "XAUUSDc" || row.tradeReady !== false ||
        !["WAIT","CANDIDATE"].includes(row.decision) ||
        typeof row.confirmedM5AtUTC !== "string" ||
        !Number.isFinite(Date.parse(row.confirmedM5AtUTC)) ||
        typeof row.observedAtUTC !== "string" ||
        !Number.isFinite(Date.parse(row.observedAtUTC)) ||
        typeof row.reason !== "string" || row.reason.length > 240 ||
        typeof row.dayWita !== "string" ||
        row.dayWita !== dayWita(new Date(row.observedAtUTC)) ||
        (row.decision === "CANDIDATE" && (!row.candidate ||
          row.candidate.confirmedM5AtUTC !== row.confirmedM5AtUTC ||
          row.candidate.observedAtUTC !== row.observedAtUTC)) ||
        (row.decision === "WAIT" && row.candidate !== null)) {
      throw Error("INTRADAY_JOURNAL_INTEGRITY_FAILED: record " + (i+1));
    }
    const time = Date.parse(row.confirmedM5AtUTC);
    if (time <= prevClosedMs) throw Error("INTRADAY_JOURNAL_NON_MONOTONIC: record " + (i+1));
    prevClosedMs = time;
    lastHash = row.hash;
    rows.push(row);
  }
  return {rows, lastHash};
}
export function appendDecision(file, state, scan, confirmedM5AtUTC) {
  if (!state || !Array.isArray(state.rows) || typeof state.lastHash !== "string")
    throw Error("Journal state invalid");
  const closedMs = Date.parse(confirmedM5AtUTC);
  if (!Number.isFinite(closedMs) ||
      (state.rows.length && closedMs <= Date.parse(state.rows.at(-1).confirmedM5AtUTC)))
    return false;
  if (!scan || !["WAIT","CANDIDATE"].includes(scan.status) ||
      typeof scan.checkedAtUTC !== "string" ||
      !Number.isFinite(Date.parse(scan.checkedAtUTC)) ||
      Date.parse(scan.checkedAtUTC)-closedMs < 0 ||
      Date.parse(scan.checkedAtUTC)-closedMs > 120000 ||
      (scan.candidate && (scan.candidate.confirmedM5AtUTC !== confirmedM5AtUTC ||
        scan.candidate.observedAtUTC !== scan.checkedAtUTC))) {
    throw Error("INVALID_OBSERVATION_WINDOW_OR_CANDIDATE");
  }
  const base = {
    version:VERSION, broker:"HFM", symbol:"XAUUSDc",
    tradeReady:false, automaticBrokerOrders:false,
    confirmedM5AtUTC, observedAtUTC:scan.checkedAtUTC,
    dayWita:dayWita(new Date(scan.checkedAtUTC)),
    decision:scan.status, reason:String(scan.reason).slice(0,240),
    candidate:scan.candidate, prevHash:state.lastHash,
  };
  const row = {...base, hash:hex256(JSON.stringify(base))};
  const json = JSON.stringify(row) + "\n";
  mkdirSync(dirname(file), {recursive:true});
  const fd = openSync(file, "a", 0o600);
  try {
    writeSync(fd, json);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  state.rows.push(row);
  state.lastHash = row.hash;
  return true;
}

/**
 * Lifetime-of-this-LOCAL-ledger diagnostic. These are observations, not an
 * unbiased historical backtest, executable fills, or profit statistics.
 * Older decisions before quote monitoring started are NOT_MONITORED.
 */
export function cumulativeEvidence(state, outcomeState = null) {
  const counts = {NOT_MONITORED:0,OBSERVING:0,TP_OBSERVED:0,
    SL_OBSERVED:0,TIME_LIMIT:0,DATA_GAP:0};
  let candidates=0,waits=0;
  for (const row of state.rows) {
    if (row.decision==="WAIT") {waits++;continue;}
    if (row.decision!=="CANDIDATE") throw Error("INTRADAY_EVIDENCE_INVALID_DECISION");
    candidates++;
    const tracked=outcomeState?.index?.get(row.candidate.id);
    const terminal=tracked?.finished===true ? tracked.lastKind : null;
    const key=terminal && Object.hasOwn(counts,terminal) ? terminal
      :tracked ? "OBSERVING" : "NOT_MONITORED";
    counts[key]++;
  }
  return {
    version:"HFM_M5_CUMULATIVE_EVIDENCE_V1",
    mode:"SAMPLED_QUOTE_RESEARCH_ONLY",
    scope:"LOCAL_APPEND_ONLY_RECORDED_DAYS",
    scannedM5Bars:state.rows.length,candidates,waits,counts,
    tradeReady:false,realizedPnlAvailable:false,
  };
}

export function publicView(state, health, at = new Date(), outcomeState = null) {
  const now = at.valueOf();
  const day = dayWita(at);
  const dayRows = state.rows.filter(x => x.dayWita === day);
  const candidates = dayRows.filter(x => x.decision === "CANDIDATE").map(x => x.candidate);
  const latest = dayRows.at(-1) ?? null;
  const updated = health?.checkedAtUTC;
  const recentHealth = typeof updated === "string" &&
    Math.abs(now - Date.parse(updated)) <= 45000;
  const fresh = recentHealth && health?.status === "SOURCE_VALID";
  const current = fresh && latest?.decision === "CANDIDATE" &&
    latest.candidate && now <= Date.parse(latest.candidate.expiresAtUTC) &&
    now >= Date.parse(latest.candidate.observedAtUTC) - 5000
      ? latest.candidate : null;
  const reasons = {};
  for (const row of dayRows) {
    if (row.decision === "WAIT") {
      const reason = row.reason;
      reasons[reason] = (reasons[reason] ?? 0) + 1;
    }
  }
  const rejectionReasons = Object.entries(reasons)
    .sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8).map(([reason,count]) => ({reason,count}));
  return {
    version:VERSION, mode:"LOCAL_READ_ONLY", broker:"HFM",
    symbol:"XAUUSDc", tradeReady:false,
    strategyStatus:"EXPERIMENTAL_NOT_BACKTESTED",
    checkedAtUTC:updated ?? null,
    observerStatus:recentHealth ? health.status : "OBSERVER_STALE",
    sourceReason:recentHealth ? (health.reason ?? null) : "Observer heartbeat is missing or expired.",
    dataReady:!!fresh,
    timezone:"Asia/Makassar",
    dayWita:day,
    scannedM5Bars:dayRows.length,
    candidatesToday:candidates.length,
    waitsToday:dayRows.length - candidates.length,
    rejectionReasons,
    latestDecision:latest ? {
      status:latest.decision, reason:latest.reason,
      confirmedM5AtUTC:latest.confirmedM5AtUTC,
      observedAtUTC:latest.observedAtUTC,
    } : null,
    activeCandidate:current,
    history:candidates.slice(-40),
    outcomes:outcomeState ? outcomeSummary(outcomeState,candidates,at) : null,
    evidence:cumulativeEvidence(state,outcomeState),
    journalIntegrity:"SHA256_VERIFIED_ON_START_AND_APPEND",
    disclaimer:"10 is an observation goal, NOT a minimum daily entry requirement or a validated strategy. No orders.",
  };
}
export function localServer(state, getHealth = () => ({status:"WAITING"}),
  getOutcomeState = () => null) {
  return createServer((req,res) => {
    const origin = req.headers.origin;
    const host = req.headers.host;
    const response = (code,obj,extra={}) => {
      res.writeHead(code, {
        "Content-Type":"application/json; charset=utf-8",
        "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff",
        "Referrer-Policy":"no-referrer", "Vary":"Origin",
        "Access-Control-Allow-Methods":"GET, OPTIONS",
        ...(allowedOrigin(origin) ? {
          "Access-Control-Allow-Origin":origin,
          "Access-Control-Allow-Private-Network":"true",
        } : {}),
        ...extra,
      });
      res.end(JSON.stringify(obj));
    };
    if (!["127.0.0.1:8766", "localhost:8766"].includes(host) ||
        (origin && !allowedOrigin(origin)))
      return response(403, {error:"Origin/Host not permitted"});
    if (req.method === "OPTIONS") {
      if (!origin || !allowedOrigin(origin)) return response(403,{error:"Origin required"});
      res.writeHead(204, {
        "Access-Control-Allow-Origin":origin,
        "Access-Control-Allow-Private-Network":"true",
        "Access-Control-Allow-Methods":"GET, OPTIONS",
        "Access-Control-Allow-Headers":"Content-Type",
        "Vary":"Origin",
      });
      return res.end();
    }
    if (req.method !== "GET") return response(405,{error:"Read-only"});
    if (req.url !== "/v1/intraday") return response(404,{error:"Unknown endpoint"});
    return response(200,publicView(state,getHealth(),new Date(),getOutcomeState()));
  });
}
export async function pollOnce(state, health, file, fetcher=fetch,
  at=new Date(), outcomeTracker=null) {
  let status = "SOURCE_UNAVAILABLE";
  let reason = "HFM snapshot unavailable";
  let verifiedSnapshot = null;
  try {
    const res = await fetcher("http://127.0.0.1:8765/v1/snapshot", {
      method:"GET", headers:{Accept:"application/json"}, redirect:"error",
      signal:AbortSignal.timeout(5000),
    });
    if (!res.ok) throw Error("HTTP " + res.status);
    const payload = await res.json();
    const scan = scanHfmIntradayOpportunity(payload, at);
    const m5 = payload?.timeframes?.M5;
    const closedMs = Date.parse(m5?.lastCompletedAt ?? "");
    const from = m5?.intervalSeconds;
    const hasClosed = from === 300 && Array.isArray(m5?.bars) &&
      Number.isFinite(closedMs) && m5.bars.length >= 200 &&
      m5.bars.at(-1)?.time === m5.lastCompletedAt;
    const recent = hasClosed && at.valueOf()-closedMs-300000 >= 0 &&
      at.valueOf()-closedMs-300000 <= 120000;
    const sourceValid = payload?.status === "LIVE" &&
      payload?.brokerVerified === true && payload?.broker === "HFM" &&
      payload?.mode === "LOCAL_READ_ONLY";
    if (!sourceValid) {
      status = "SOURCE_UNAVAILABLE";
      reason = "Bridge is not verified LIVE HFM.";
    } else {
      status = "SOURCE_VALID";
      reason = scan.reason;
      // Parser failures produce WAIT and cannot be turned into recorded data.
      // Recording WAIT when full snapshot not validated would misclassify
      // an offline source as a strategy rejection. Require strict read-only QC.
      const {inspectHfmMt5Snapshot} = await import("../src/lib/hfm-mt5-bridge.ts");
      if (!inspectHfmMt5Snapshot(payload,at).dataReady) {
        status = "SOURCE_UNAVAILABLE";
        reason = "Bridge snapshot failed full four-timeframe validation.";
      } else {
        verifiedSnapshot = payload;
      }
      if (verifiedSnapshot && recent) {
        const before = state.rows.at(-1)?.confirmedM5AtUTC;
        if (!before || Date.parse(m5.lastCompletedAt)+300000 > Date.parse(before)) {
          const closedAt = new Date(closedMs+300000).toISOString();
          if (appendDecision(file,state,scan,closedAt)) {
            console.log(JSON.stringify({event:"CLOSED_M5_OBSERVED",
              decision:scan.status,confirmedM5AtUTC:closedAt}),"\n");
          }
        }
      }
    }
  } catch (err) {
    if (typeof err?.message === "string" &&
        /(JOURNAL|INVALID_OBSERVATION)/.test(err.message)) throw err;
    status = "SOURCE_UNAVAILABLE";
    reason = "HFM bridge could not supply valid fresh data.";
  }
  if (outcomeTracker) {
    // Only enroll an existing decision if it was really observed within
    // the last 120 seconds. Earlier research events remain NOT_MONITORED;
    // starting after an upgrade never fabricates historical quote paths.
    const latest = state.rows.at(-1);
    if (verifiedSnapshot && latest?.decision === "CANDIDATE") {
      startOutcome(outcomeTracker.file,outcomeTracker.state,
        latest.candidate,at);
    }
    // Quote-side follow-through is prospectively sampled, independently
    // hash-chained. Invalid/offline sources can only lead to DATA_GAP.
    observeOutcomes(outcomeTracker.file,outcomeTracker.state,
      verifiedSnapshot,at);
  }
  health.status = status;
  health.reason = reason;
  health.checkedAtUTC = at.toISOString();
}
async function run() {
  const file = ledgerPath();
  const state = verifiedJournal(file);
  // Separate append-only outcome ledger: existing V2-A and M5 decision
  // journals are never changed, reset, rehashed or backfilled.
  const outcomeFile = outcomePath();
  const outcomeState = verifiedOutcomeJournal(outcomeFile);
  const outcomeTracker = {file:outcomeFile,state:outcomeState};
  const health = {status:"WAITING",reason:"Starting observation",checkedAtUTC:new Date().toISOString()};
  const server = localServer(state,()=>health,()=>outcomeState);
  server.on("error", err => {
    console.error("Observer port unavailable; do not start duplicate:",String(err?.code ?? "ERROR"));
    process.exitCode = 1;
  });
  await new Promise((ok,fail) => {
    server.once("error",fail);
    server.listen(PORT,HOST,ok);
  });
  console.log("HFM intraday local observer ready at http://127.0.0.1:8766/v1/intraday");
  console.log("Journal append-only in LOCALAPPDATA. No orders. Experimental only.");
  let working = false;
  const loop = async () => {
    if (working) return;
    working = true;
    try {await pollOnce(state,health,file,fetch,new Date(),outcomeTracker);}
    catch (e) {
      console.error("Observer stopped due to journal/validation failure:",String(e?.message ?? e));
      server.close();
      process.exitCode = 1;
      clearInterval(timer);
    } finally {working = false;}
  };
  const timer = setInterval(loop,15000);
  await loop();
  const shutdown = () => {
    clearInterval(timer);
    server.close(()=>{process.exitCode ??= 0;});
  };
  process.once("SIGINT",shutdown);
  process.once("SIGTERM",shutdown);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  run().catch(e => {
    console.error("Observer refused to start:",String(e?.message ?? e));
    process.exitCode = 1;
  });
}
