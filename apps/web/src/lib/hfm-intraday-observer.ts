/** Strict parser for the independent, locally journaled HFM M5 observer. */
import type {IntradayCandidate} from "./hfm-intraday-opportunity.ts";

export const INTRADAY_OBSERVER_URL="http://127.0.0.1:8766/v1/intraday";
export const INTRADAY_OBSERVER_VERSION="HFM_INTRADAY_OBSERVER_V1";

export type M5OutcomeStatus=
  "NOT_MONITORED"|"OBSERVING"|"TP_OBSERVED"|"SL_OBSERVED"|"TIME_LIMIT"|"DATA_GAP";
export type M5SampledQuoteOutcome={
  version:"HFM_M5_SAMPLED_QUOTE_AUDIT_V1";
  mode:"SAMPLED_QUOTE_RESEARCH_ONLY";
  horizonMinutes:60;maxGapSeconds:45;sampledIntervalSeconds:15;
  realizedPnlAvailable:false;
  counts:Record<M5OutcomeStatus,number>;
  results:{
    id:string;side:"BUY"|"SELL";
    pattern:IntradayCandidate["pattern"];observedAtUTC:string;
    status:M5OutcomeStatus;atUTC:string|null;grossQuoteR:number|null;
  }[];
};
const outcomeStatuses:M5OutcomeStatus[]=[
  "NOT_MONITORED","OBSERVING","TP_OBSERVED","SL_OBSERVED",
  "TIME_LIMIT","DATA_GAP",
];
export type HfmM5CumulativeEvidence={
  version:"HFM_M5_CUMULATIVE_EVIDENCE_V1";
  mode:"SAMPLED_QUOTE_RESEARCH_ONLY";
  scope:"LOCAL_APPEND_ONLY_RECORDED_DAYS";
  scannedM5Bars:number;candidates:number;waits:number;
  counts:Record<M5OutcomeStatus,number>;
  tradeReady:false;realizedPnlAvailable:false;
};
export type IntradayBackgroundSummary={
  version:typeof INTRADAY_OBSERVER_VERSION;
  mode:"LOCAL_READ_ONLY";broker:"HFM";symbol:"XAUUSDc";
  tradeReady:false;strategyStatus:"EXPERIMENTAL_NOT_BACKTESTED";
  checkedAtUTC:string|null;observerStatus:string;sourceReason:string|null;
  dataReady:boolean;timezone:"Asia/Makassar";dayWita:string;
  scannedM5Bars:number;candidatesToday:number;waitsToday:number;
  rejectionReasons:{reason:string;count:number}[];
  latestDecision:null|{status:"CANDIDATE"|"WAIT";reason:string;
    confirmedM5AtUTC:string;observedAtUTC:string};
  activeCandidate:IntradayCandidate|null;
  history:IntradayCandidate[];
  outcomes:M5SampledQuoteOutcome|null;
  evidence:HfmM5CumulativeEvidence|null;
  journalIntegrity:"SHA256_VERIFIED_ON_START_AND_APPEND";
};
export type IntradayBackgroundAssessment={
  data:IntradayBackgroundSummary|null;reason:string|null;
};
const rec=(v:unknown):v is Record<string,unknown>=>
  typeof v==="object"&&v!==null&&!Array.isArray(v);
const finite=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n);
const count=(n:unknown):n is number=>Number.isSafeInteger(n)&&finite(n)&&n>=0;
const iso=(v:unknown):v is string=>typeof v==="string"&&v.length<=40&&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(v)&&Number.isFinite(Date.parse(v));
const day=(at:Date)=>{
  const parts=new Intl.DateTimeFormat("en-CA",{
    timeZone:"Asia/Makassar",year:"numeric",month:"2-digit",day:"2-digit",
  }).formatToParts(at);
  const pick=(x:string)=>parts.find(p=>p.type===x)?.value??"";
  return pick("year")+"-"+pick("month")+"-"+pick("day");
};
function validateCandidate(raw:unknown):IntradayCandidate|null{
  if(!rec(raw)||typeof raw.id!=="string"||raw.id.length>140||
     !["BUY","SELL"].includes(String(raw.side))||
     !["M5_PULLBACK","M5_BREAKOUT","M5_CONTINUATION"].includes(String(raw.pattern))||
     !iso(raw.confirmedM5AtUTC)||!iso(raw.observedAtUTC)||
     !iso(raw.expiresAtUTC)||
     !Array.isArray(raw.notes)||raw.notes.length>10||
     !raw.notes.every(v=>typeof v==="string"&&v.length<=240)||
     ![raw.indicativeEntry,raw.stopLoss,raw.takeProfit,raw.riskPrice,
       raw.riskRewardGross,raw.spreadAtObservation,raw.atrM5,raw.rsiM5]
      .every(finite))return null;
  const side=raw.side as "BUY"|"SELL";
  const entry=raw.indicativeEntry as number;
  const stop=raw.stopLoss as number;
  const tp=raw.takeProfit as number;
  if(entry<=0||stop<=0||tp<=0||(raw.riskPrice as number) <= 0||
     (raw.riskRewardGross as number)<1.5||
     (side==="BUY" ? !(stop<entry&&entry<tp) : !(tp<entry&&entry<stop))||
     Date.parse(raw.expiresAtUTC)<Date.parse(raw.observedAtUTC)||
     Date.parse(raw.expiresAtUTC)-Date.parse(raw.confirmedM5AtUTC)>121000)
    return null;
  return {
    id:raw.id,side,pattern:raw.pattern as IntradayCandidate["pattern"],
    confirmedM5AtUTC:raw.confirmedM5AtUTC,
    observedAtUTC:raw.observedAtUTC,expiresAtUTC:raw.expiresAtUTC,
    indicativeEntry:entry,stopLoss:stop,takeProfit:tp,
    riskPrice:raw.riskPrice as number,
    riskRewardGross:raw.riskRewardGross as number,
    spreadAtObservation:raw.spreadAtObservation as number,
    rsiM5:raw.rsiM5 as number,atrM5:raw.atrM5 as number,
    notes:raw.notes as string[],
  };
}
function inspectOutcomeSummary(raw:unknown,history:IntradayCandidate[]){
  if(!rec(raw)||raw.version!=="HFM_M5_SAMPLED_QUOTE_AUDIT_V1"||
     raw.mode!=="SAMPLED_QUOTE_RESEARCH_ONLY"||
     raw.realizedPnlAvailable!==false||
     raw.horizonMinutes!==60||raw.maxGapSeconds!==45||
     raw.sampledIntervalSeconds!==15||
     !rec(raw.counts)||!Array.isArray(raw.results)||
     raw.results.length>40)return null;
  const counts={} as Record<M5OutcomeStatus,number>;
  for(const status of outcomeStatuses){
    if(!count(raw.counts[status])||raw.counts[status]>raw.results.length)
      return null;
    counts[status]=raw.counts[status] as number;
  }
  const total=outcomeStatuses.reduce((v,k)=>v+counts[k],0);
  if(total!==raw.results.length||raw.results.length!==history.length)return null;
  const results:M5SampledQuoteOutcome["results"]=[];
  for(let i=0;i<raw.results.length;i++){
    const entry=raw.results[i];
    const expected=history[i];
    if(!rec(entry)||entry.id!==expected.id||entry.side!==expected.side||
       entry.pattern!==expected.pattern||
       entry.observedAtUTC!==expected.observedAtUTC||
       !outcomeStatuses.includes(entry.status as M5OutcomeStatus)||
       !(entry.atUTC===null||iso(entry.atUTC))||
       !(entry.grossQuoteR===null||
         (finite(entry.grossQuoteR)&&Math.abs(entry.grossQuoteR)<100000))||
       (entry.status==="NOT_MONITORED"&&
         (entry.atUTC!==null||entry.grossQuoteR!==null))||
       (entry.status==="DATA_GAP"&&entry.grossQuoteR!==null))
       return null;
    results.push({
      id:entry.id as string,side:entry.side as "BUY"|"SELL",
      pattern:entry.pattern as IntradayCandidate["pattern"],
      observedAtUTC:entry.observedAtUTC as string,
      status:entry.status as M5OutcomeStatus,
      atUTC:entry.atUTC as string|null,
      grossQuoteR:entry.grossQuoteR as number|null,
    });
  }
  const tally=Object.fromEntries(outcomeStatuses.map(status=>[
    status,results.filter(x=>x.status===status).length,
  ]));
  if(outcomeStatuses.some(status=>counts[status]!==tally[status]))return null;
  return {
    version:"HFM_M5_SAMPLED_QUOTE_AUDIT_V1" as const,
    mode:"SAMPLED_QUOTE_RESEARCH_ONLY" as const,
    horizonMinutes:60 as const,maxGapSeconds:45 as const,
    sampledIntervalSeconds:15 as const,realizedPnlAvailable:false as const,
    counts,results,
  };
}

function inspectCumulativeEvidence(raw:unknown):HfmM5CumulativeEvidence|null{
  if(!rec(raw)||raw.version!=="HFM_M5_CUMULATIVE_EVIDENCE_V1"||
     raw.mode!=="SAMPLED_QUOTE_RESEARCH_ONLY"||
     raw.scope!=="LOCAL_APPEND_ONLY_RECORDED_DAYS"||
     raw.tradeReady!==false||raw.realizedPnlAvailable!==false||
     !count(raw.scannedM5Bars)||!count(raw.candidates)||!count(raw.waits)||
     raw.candidates+raw.waits!==raw.scannedM5Bars||
     !rec(raw.counts))return null;
  const counts={} as Record<M5OutcomeStatus,number>;
  let total=0;
  for(const status of outcomeStatuses){
    const value=raw.counts[status];
    if(!count(value)||value>raw.candidates)return null;
    counts[status]=value;
    total+=value;
  }
  if(total!==raw.candidates)return null;
  return {
    version:"HFM_M5_CUMULATIVE_EVIDENCE_V1",
    mode:"SAMPLED_QUOTE_RESEARCH_ONLY",
    scope:"LOCAL_APPEND_ONLY_RECORDED_DAYS",
    scannedM5Bars:raw.scannedM5Bars,candidates:raw.candidates,
    waits:raw.waits,counts,tradeReady:false,realizedPnlAvailable:false,
  };
}

export function inspectIntradayBackground(
  payload:unknown,now:Date=new Date(),
):IntradayBackgroundAssessment{
  if(!Number.isFinite(now.getTime()))throw Error("Waktu browser tidak valid");
  if(!rec(payload)||payload.version!==INTRADAY_OBSERVER_VERSION||
    payload.mode!=="LOCAL_READ_ONLY"||payload.broker!=="HFM"||
    payload.symbol!=="XAUUSDc"||payload.tradeReady!==false||
    payload.strategyStatus!=="EXPERIMENTAL_NOT_BACKTESTED"||
    payload.timezone!=="Asia/Makassar"||
    typeof payload.dayWita!=="string"||
    !/^\d{4}-\d{2}-\d{2}$/.test(payload.dayWita)||
    !count(payload.scannedM5Bars)||!count(payload.candidatesToday)||
    !count(payload.waitsToday)||payload.candidatesToday>payload.scannedM5Bars||
    payload.candidatesToday+payload.waitsToday!==payload.scannedM5Bars||
    typeof payload.dataReady!=="boolean"||
    typeof payload.observerStatus!=="string"||
    payload.observerStatus.length>80||
    payload.journalIntegrity!=="SHA256_VERIFIED_ON_START_AND_APPEND"||
    !Array.isArray(payload.rejectionReasons)||payload.rejectionReasons.length>8||
    !Array.isArray(payload.history)||payload.history.length>40||
    !(payload.checkedAtUTC===null||iso(payload.checkedAtUTC))||
    !(payload.sourceReason===null||(
      typeof payload.sourceReason==="string"&&payload.sourceReason.length<=300)))
      return {data:null,reason:"Sumber observer tidak terverifikasi."};
  const history:IntradayCandidate[]=[];
  const seen=new Set<string>();
  for(const item of payload.history){
    const v=validateCandidate(item);
    if(!v||seen.has(v.id)||day(new Date(v.observedAtUTC))!==payload.dayWita)
      return {data:null,reason:"Jurnal kandidat observer tidak konsisten."};
    seen.add(v.id);history.push(v);
  }
  if(history.length>payload.candidatesToday)
    return {data:null,reason:"Jumlah kandidat observer tidak cocok."};
  const reasons:IntradayBackgroundSummary["rejectionReasons"]=[];
  for(const raw of payload.rejectionReasons){
    if(!rec(raw)||typeof raw.reason!=="string"||raw.reason.length>240||
       !count(raw.count)||raw.count>payload.waitsToday)
      return {data:null,reason:"Funnel penolakan tidak valid."};
    reasons.push({reason:raw.reason,count:raw.count});
  }
  let latest:IntradayBackgroundSummary["latestDecision"]=null;
  if(payload.latestDecision!==null){
    const d=payload.latestDecision;
    if(!rec(d)||!["WAIT","CANDIDATE"].includes(String(d.status))||
      typeof d.reason!=="string"||d.reason.length>240||
      !iso(d.confirmedM5AtUTC)||!iso(d.observedAtUTC))
      return {data:null,reason:"Keputusan terakhir observer tidak valid."};
    latest={status:d.status as "WAIT"|"CANDIDATE",reason:d.reason,
      confirmedM5AtUTC:d.confirmedM5AtUTC,observedAtUTC:d.observedAtUTC};
  }
  let active=payload.activeCandidate===null?null:validateCandidate(payload.activeCandidate);
  if(payload.activeCandidate!==null&&!active)
    return {data:null,reason:"Kandidat aktif observer tidak valid."};
  const outcomeRaw=payload.outcomes;
  const outcomes=outcomeRaw===undefined||outcomeRaw===null
    ?null:inspectOutcomeSummary(outcomeRaw,history);
  if(outcomeRaw!==undefined&&outcomeRaw!==null&&!outcomes)
    return {data:null,reason:"Audit hasil kuotasi M5 tidak konsisten."};
  // Optional to preserve compatibility with a currently running old observer.
  // Do not invent historical totals when the server has not been upgraded.
  const evidenceRaw=payload.evidence;
  const evidence=evidenceRaw===undefined||evidenceRaw===null
    ?null:inspectCumulativeEvidence(evidenceRaw);
  if(evidenceRaw!==undefined&&evidenceRaw!==null&&
     (!evidence||evidence.scannedM5Bars<payload.scannedM5Bars||
      evidence.candidates<payload.candidatesToday))
    return {data:null,reason:"Bukti kumulatif observer tidak konsisten."};
  const checked=payload.checkedAtUTC;
  const heartbeatFresh=checked!==null&&
    -5000<=now.getTime()-Date.parse(checked)&&
    now.getTime()-Date.parse(checked)<=45000;
  // Active candidates are NEVER shown after expiry or stale heartbeat.
  if(!heartbeatFresh||!payload.dataReady||
     payload.observerStatus!=="SOURCE_VALID"||
     (active&&now.getTime()>Date.parse(active.expiresAtUTC))){
    active=null;
  }
  const data:IntradayBackgroundSummary={
    version:INTRADAY_OBSERVER_VERSION,mode:"LOCAL_READ_ONLY",
    broker:"HFM",symbol:"XAUUSDc",tradeReady:false,
    strategyStatus:"EXPERIMENTAL_NOT_BACKTESTED",
    checkedAtUTC:checked,observerStatus:payload.observerStatus,
    sourceReason:payload.sourceReason,dataReady:heartbeatFresh&&payload.dataReady,
    timezone:"Asia/Makassar",dayWita:payload.dayWita,
    scannedM5Bars:payload.scannedM5Bars,candidatesToday:payload.candidatesToday,
    waitsToday:payload.waitsToday,rejectionReasons:reasons,
    latestDecision:latest,activeCandidate:active,history,outcomes,evidence,
    journalIntegrity:"SHA256_VERIFIED_ON_START_AND_APPEND",
  };
  return {data,reason:heartbeatFresh?null:"Observer belum memiliki heartbeat baru."};
}
