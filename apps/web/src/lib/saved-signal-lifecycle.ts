import type { Candle } from "./market-csv.ts";
import type { ConditionalTradePlan } from "./conditional-trade-plan.ts";
import {
  inspectNextSessionOutcome,
  type HistoricalPlanObservation,
} from "./signal-outcome-audit.ts";

export type SignalAsset = "IDX" | "XAUUSD";
export type SavedSignalSnapshot = {
  version: "USER_SAVED_EOD_SIGNAL_V1";
  key: string;
  market: SignalAsset;
  symbol: string;
  savedAt: string;
  plan: ConditionalTradePlan;
  lastCheckedAt: string | null;
  observation: HistoricalPlanObservation | null;
};
export const signalPrefix = "signalmonitorv1:";
export const maximumSavedSignals = 40;
const symbolRegex = /^[A-Z0-9]{2,7}$/;
const dayRegex = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(date: unknown): date is string {
  return typeof date === "string" && dayRegex.test(date)
    && Number.isFinite(Date.parse(date+"T00:00:00Z"))
    && new Date(date+"T00:00:00Z").toISOString().slice(0,10) === date;
}
function isIsoTime(t:unknown):t is string {
  if(typeof t!=="string"||!/^\d{4}-\d{2}-\d{2}T/.test(t))return false;
  const d=Date.parse(t);
  return Number.isFinite(d)&&new Date(d).toISOString()===t;
}
function isNumber(n:unknown):n is number {
  return typeof n==="number"&&Number.isFinite(n)&&n>0;
}
export function normalizeSignalTarget(input:unknown):
  {market:SignalAsset;symbol:string}|null {
  if(!input||typeof input!=="object")return null;
  const x=input as Record<string,unknown>;
  if(x.market==="XAUUSD"&&x.symbol==="XAUUSD")
    return {market:"XAUUSD",symbol:"XAUUSD"};
  if(x.market==="IDX"&&typeof x.symbol==="string"
    &&symbolRegex.test(x.symbol))return {market:"IDX",symbol:x.symbol};
  return null;
}
export function signalKey(market:SignalAsset,symbol:string,referenceDate:string) {
  const target=normalizeSignalTarget({market,symbol});
  if(!target||!isIsoDate(referenceDate))throw Error("Identitas sinyal tidak valid.");
  return signalPrefix+market+":"+symbol+":"+referenceDate;
}
function hasValidAction(plan:ConditionalTradePlan):boolean {
  if(plan.decision==="WAIT"||plan.vetoes.length>0)return false;
  if(plan.market==="IDX"&&plan.decision==="SELL") {
    const alert=plan.stockExitAlert;
    return plan.mainSetup===null && alert?.direction==="SELL_TO_EXIT_ONLY"
      && isNumber(alert.belowPrice)&&alert.takeProfit===null;
  }
  const setup=plan.mainSetup;
  if(!setup||setup.market!==plan.market||setup.direction!==plan.decision)return false;
  if(![setup.entry,setup.stopLoss,setup.takeProfit1,setup.takeProfit2,
    setup.riskPerUnit].every(isNumber))return false;
  return setup.direction==="BUY"
    ? setup.stopLoss<setup.entry&&setup.entry<setup.takeProfit1&&setup.takeProfit1<setup.takeProfit2
    : setup.takeProfit2<setup.takeProfit1&&setup.takeProfit1<setup.entry&&setup.entry<setup.stopLoss;
}
export function createSavedSignalSnapshot(
  plan:ConditionalTradePlan,
  savedAt:Date=new Date(),
):SavedSignalSnapshot {
  const target=normalizeSignalTarget({market:plan.market,symbol:plan.symbol});
  if(!target||plan.version!=="CONDITIONAL_EOD_SETUP_V1"
    ||plan.source!=="EODHD"||plan.isRealtime!==false
    ||plan.timeframe!=="1day"||plan.requiresManualConfirmation!==true
    ||!isIsoDate(plan.referenceDate)||!isNumber(plan.referenceClose)
    ||!Array.isArray(plan.vetoes)||!hasValidAction(plan)
    ||!Number.isFinite(savedAt.valueOf()))
    throw Error("Hanya rencana BUY/SELL EOD asli yang valid dapat disimpan.");
  const key=signalKey(target.market,target.symbol,plan.referenceDate);
  return {
    version:"USER_SAVED_EOD_SIGNAL_V1",key,
    market:target.market,symbol:target.symbol,
    savedAt:savedAt.toISOString(),plan,lastCheckedAt:null,observation:null,
  };
}

/** Treat app_settings JSON as untrusted user-owned data; don't run corrupt plans. */
export function readSavedSignalSnapshot(value:unknown):SavedSignalSnapshot|null {
  if(!value||typeof value!=="object")return null;
  const r=value as Partial<SavedSignalSnapshot>;
  if(r.version!=="USER_SAVED_EOD_SIGNAL_V1"||!isIsoTime(r.savedAt))return null;
  const p=r.plan;
  if(!p||!r.market||!r.symbol||!isIsoDate(p.referenceDate)
    ||!Array.isArray(p.vetoes))return null;
  try {
    const verify=createSavedSignalSnapshot(p,new Date(r.savedAt));
    if(r.key!==verify.key||r.market!==verify.market||r.symbol!==verify.symbol)return null;
  } catch { return null; }
  if(r.lastCheckedAt!==null&&!isIsoTime(r.lastCheckedAt))return null;
  if(r.observation!==null&&r.observation!==undefined){
    const o=r.observation;
    const validStatuses=new Set([
      "NO_TRIGGER","ENTRY_RANGE_ONLY","TP1_RANGE_TOUCHED",
      "TP2_RANGE_TOUCHED","STOP_RANGE_TOUCHED",
      "AMBIGUOUS_INTRABAR","OPEN_GAP_UNPRICED",
      "EXIT_ALERT_RANGE_TOUCHED",
    ]);
    const expectedEntry=p.mainSetup?.entry??p.stockExitAlert?.belowPrice;
    if(o.signalDate!==p.referenceDate
      ||!isIsoDate(o.followingSessionDate)
      ||o.followingSessionDate<=o.signalDate
      ||!isNumber(o.entry)||o.entry!==expectedEntry
      ||!validStatuses.has(o.status)
      ||o.decision!==p.decision
      ||![o.observedOpen,o.observedHigh,o.observedLow].every(isNumber)
      ||o.observedLow>o.observedOpen||o.observedHigh<o.observedOpen
      ||o.observedLow>o.observedHigh
      ||typeof o.note!=="string"||o.note.length>500
      ||!isIsoTime(r.lastCheckedAt))return null;
  }
  return {
    version:"USER_SAVED_EOD_SIGNAL_V1",
    key:r.key!,market:r.market!,symbol:r.symbol!,savedAt:r.savedAt,
    plan:p,lastCheckedAt:r.lastCheckedAt??null,observation:r.observation??null,
  };
}

/**
 * Observe ONLY the first real EOD candle chronologically after the saved signal.
 * No hypothetical fill, no status change when the next candle is unavailable.
 */
export function evaluateSavedSignalSnapshot(
  snapshot:SavedSignalSnapshot,candles:Candle[],checkedAt:Date=new Date(),
):SavedSignalSnapshot {
  if(!Number.isFinite(checkedAt.valueOf()))throw Error("Waktu evaluasi tidak valid.");
  if(!readSavedSignalSnapshot(snapshot))throw Error("Snapshot tidak lolos validasi.");
  const next=candles.find(c=>c.time.slice(0,10)>snapshot.plan.referenceDate!);
  const observation=next?inspectNextSessionOutcome(snapshot.plan,next):null;
  return {
    ...snapshot,lastCheckedAt:checkedAt.toISOString(),
    observation:observation??snapshot.observation,
  };
}
