/**
 * Forward-only, sampled-quote audit for experimental HFM M5 candidates.
 *
 * NOT a trading engine: every result means first observed level in sparse
 * bid/ask snapshots, never exchange/broker execution, realized PnL, or
 * complete intrapoll price path. Never modifies frozen V2-A journals.
 */
import {createHash} from "node:crypto";
import {existsSync, readFileSync, mkdirSync, openSync, writeSync, fsyncSync, closeSync} from "node:fs";
import {dirname, join} from "node:path";
import {homedir} from "node:os";

export const OUTCOME_VERSION="HFM_M5_SAMPLED_QUOTE_AUDIT_V1";
export const OUTCOME_FILE="m5_intraday_outcomes_v1.jsonl";
export const OUTCOME_FIRST_HASH="0".repeat(64);
export const OUTCOME_MAX_BYTES=64*1024*1024;
export const OUTCOME_HORIZON_MS=60*60_000;
export const OUTCOME_MAX_GAP_MS=45_000;
const TERMINALS=new Set(["TP_OBSERVED","SL_OBSERVED","TIME_LIMIT","DATA_GAP"]);

export function outcomePath(){
  const base=process.env.LOCALAPPDATA||join(homedir(),".local","share");
  return join(base,"MarketIntelligenceAI","intraday",OUTCOME_FILE);
}
const digest=s=>createHash("sha256").update(s,"utf8").digest("hex");
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const iso=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&v.length<=40;
const timestamp=v=>new Date(v).toISOString();
const entryMeta=c=>({
  id:c.id,side:c.side,pattern:c.pattern,
  observedAtUTC:c.observedAtUTC,
  entry:c.indicativeEntry,stop:c.stopLoss,target:c.takeProfit,
  risk:c.riskPrice,
});
const candidateValid=c=>c&&typeof c==="object"&&!Array.isArray(c)&&
  typeof c.id==="string"&&c.id.length>3&&c.id.length<=140&&
  ["BUY","SELL"].includes(c.side)&&
  ["M5_PULLBACK","M5_BREAKOUT","M5_CONTINUATION"].includes(c.pattern)&&
  iso(c.observedAtUTC)&&
  [c.entry,c.stop,c.target,c.risk].every(x=>finite(x)&&x>0)&&
  (c.side==="BUY"?(c.stop<c.entry&&c.entry<c.target):
    (c.target<c.entry&&c.entry<c.stop))&&
  Math.abs(Math.abs(c.entry-c.stop)-c.risk)<0.1;
const stubValid=row=>row&&typeof row==="object"&&!Array.isArray(row)&&
  row.version===OUTCOME_VERSION&&iso(row.atUTC)&&
  typeof row.id==="string"&&row.id.length>3&&row.id.length<=140&&
  typeof row.hash==="string"&&/^[0-9a-f]{64}$/.test(row.hash)&&
  typeof row.prevHash==="string"&&/^[0-9a-f]{64}$/.test(row.prevHash)&&
  ["START","QUOTE","TP_OBSERVED","SL_OBSERVED","TIME_LIMIT","DATA_GAP"].includes(row.kind);
function advanceIndex(index,row){
  if(row.kind==="START"){
    if(index.has(row.id)||!candidateValid(row.candidate)||
       row.candidate.id!==row.id||
       Date.parse(row.atUTC)<Date.parse(row.candidate.observedAtUTC)||
       Date.parse(row.atUTC)-Date.parse(row.candidate.observedAtUTC)>120000)
      throw Error("M5_OUTCOME_INVALID_START_OR_DUPLICATE");
    index.set(row.id,{candidate:row.candidate,lastAt:row.atUTC,
      finished:false,lastKind:"START",markR:null,lastQuoteAtUTC:null});
    return;
  }
  const current=index.get(row.id);
  if(!current||current.finished||
     Date.parse(row.atUTC)<=Date.parse(current.lastAt))
    throw Error("M5_OUTCOME_INVALID_EVENT_ORDER");
  if(row.kind==="DATA_GAP"){
    if(row.bid!==null||row.ask!==null||row.markR!==null||
       typeof row.reason!=="string"||row.reason.length>180)
      throw Error("M5_OUTCOME_INVALID_DATA_GAP");
  }else{
    if(!finite(row.bid)||!finite(row.ask)||row.ask<=row.bid||
       !finite(row.markR)||!iso(row.quoteTickAtUTC)||
       Math.abs(Date.parse(row.atUTC)-Date.parse(row.quoteTickAtUTC))>15000||
       Math.abs(row.markR-quoteMarkR(current.candidate,row.bid,row.ask))>0.012)
      throw Error("M5_OUTCOME_BAD_QUOTE_OR_MARK");
    const {candidate}=current;
    const mark=quoteMarkR(candidate,row.bid,row.ask);
    if(row.kind==="TP_OBSERVED"&&mark<
       (candidate.side==="BUY"?
         (candidate.target-candidate.entry)/candidate.risk:
         (candidate.entry-candidate.target)/candidate.risk)-0.005)
      throw Error("M5_OUTCOME_TP_NOT_OBSERVED");
    if(row.kind==="SL_OBSERVED"&&mark>
       (candidate.side==="BUY"?
         (candidate.stop-candidate.entry)/candidate.risk:
         (candidate.entry-candidate.stop)/candidate.risk)+0.005)
      throw Error("M5_OUTCOME_SL_NOT_OBSERVED");
  }
  index.set(row.id,{...current,lastAt:row.atUTC,
    lastKind:row.kind,finished:TERMINALS.has(row.kind),
    markR:row.kind==="DATA_GAP"?null:row.markR,
    lastQuoteAtUTC:row.kind==="DATA_GAP"?
      current.lastQuoteAtUTC:row.quoteTickAtUTC,
  });
}
function blank(){
  return {rows:[],lastHash:OUTCOME_FIRST_HASH,index:new Map()};
}
export function verifiedOutcomeJournal(file){
  const state=blank();
  if(!existsSync(file))return state;
  const raw=readFileSync(file);
  if(raw.length>OUTCOME_MAX_BYTES)
    throw Error("M5_OUTCOME_JOURNAL_TOO_LARGE: retain and review without overwriting");
  if(raw.length&&raw.at(-1)!==10)
    throw Error("M5_OUTCOME_JOURNAL_PARTIAL_LINE: do not truncate");
  if(!raw.length)return state;
  for(const [i,line] of raw.toString("utf8").trimEnd().split("\n").entries()){
    if(!line)throw Error("M5_OUTCOME_JOURNAL_EMPTY_LINE");
    let row;
    try{row=JSON.parse(line);}
    catch{throw Error("M5_OUTCOME_JOURNAL_CORRUPT_JSON: line "+(i+1));}
    if(!stubValid(row)||row.prevHash!==state.lastHash||
       row.hash!==digest(JSON.stringify({...row,hash:undefined})))
      throw Error("M5_OUTCOME_JOURNAL_INTEGRITY: line "+(i+1));
    advanceIndex(state.index,row);
    state.rows.push(row);
    state.lastHash=row.hash;
  }
  return state;
}
function append(file,state,base){
  if(!state||!Array.isArray(state.rows)||!(state.index instanceof Map)||
     typeof state.lastHash!=="string")
    throw Error("M5_OUTCOME_JOURNAL_STATE_INVALID");
  const row={version:OUTCOME_VERSION,...base,prevHash:state.lastHash};
  row.hash=digest(JSON.stringify(row));
  if(!stubValid(row))throw Error("M5_OUTCOME_INVALID_ROW");
  // Index validation occurs before writing; damaged data never appended.
  const copy=new Map(state.index);
  advanceIndex(copy,row);
  const body=JSON.stringify(row)+"\n";
  mkdirSync(dirname(file),{recursive:true});
  const fd=openSync(file,"a",0o600);
  try{writeSync(fd,body);fsyncSync(fd);}
  finally{closeSync(fd);}
  state.rows.push(row);state.lastHash=row.hash;state.index=copy;
  return row;
}
export function startOutcome(file,state,candidate,at=new Date()){
  if(!Number.isFinite(at.valueOf()))throw Error("M5_OUTCOME_INVALID_TIME");
  if(!candidate||!iso(candidate.observedAtUTC)||!iso(candidate.expiresAtUTC))
    return false;
  // Never backfill a historical or expired entry, even if its original
  // decision remains in today's verified journal after software update.
  const delay=at.valueOf()-Date.parse(candidate.observedAtUTC);
  if(delay<0||delay>120000||at.valueOf()>Date.parse(candidate.expiresAtUTC))
    return false;
  if(state.index.has(candidate.id))return false;
  const meta=entryMeta(candidate);
  if(!candidateValid(meta))throw Error("M5_OUTCOME_INVALID_CANDIDATE");
  append(file,state,{kind:"START",id:meta.id,atUTC:at.toISOString(),
    candidate:meta});
  return true;
}
export function quoteMarkR(candidate,bid,ask){
  if(!finite(bid)||!finite(ask)||!(ask>bid)||
     !candidateValid(candidate))throw Error("M5_OUTCOME_BAD_QUOTE");
  const price=candidate.side==="BUY"?bid:ask;
  return (candidate.side==="BUY"?
    (price-candidate.entry):(candidate.entry-price))/candidate.risk;
}
function freshQuote(snapshot,at){
  const quote=snapshot?.quote;
  if(snapshot?.status!=="LIVE"||snapshot.brokerVerified!==true||
     snapshot.broker!=="HFM"||snapshot.symbol!=="XAUUSDc"||
     snapshot.mode!=="LOCAL_READ_ONLY"||
     !quote||!finite(quote.bid)||!finite(quote.ask)||quote.bid<=0||
     quote.ask<=quote.bid||!iso(quote.tickAt))return null;
  const age=at.valueOf()-Date.parse(quote.tickAt);
  if(age< -5000||age>15000)return null;
  return quote;
}
/**
 * Call per ~15s with ONLY a fully validated live source snapshot. If data
 * is unavailable, pass null and allow DATA_GAP to terminate uncertain spans.
 */
export function observeOutcomes(file,state,snapshot,at=new Date()){
  if(!Number.isFinite(at.valueOf()))throw Error("M5_OUTCOME_INVALID_TIME");
  const quote=freshQuote(snapshot,at);
  let appended=0;
  for(const [id,row] of state.index){
    if(row.finished)continue;
    const now=at.valueOf();
    const last=Date.parse(row.lastAt);
    if(now<=last)continue;
    if(now-last>OUTCOME_MAX_GAP_MS){
      append(file,state,{kind:"DATA_GAP",id,atUTC:at.toISOString(),
        bid:null,ask:null,markR:null,
        reason:"No continuous verified quote within 45 seconds"});
      appended++;
      continue;
    }
    if(!quote)continue;
    const mark=quoteMarkR(row.candidate,quote.bid,quote.ask);
    const price=row.candidate.side==="BUY"?quote.bid:quote.ask;
    const {candidate}=row;
    const elapsed=now-Date.parse(candidate.observedAtUTC);
    const tp=candidate.side==="BUY"?price>=candidate.target:price<=candidate.target;
    const sl=candidate.side==="BUY"?price<=candidate.stop:price>=candidate.stop;
    const kind=elapsed>=OUTCOME_HORIZON_MS?"TIME_LIMIT":
      (tp?"TP_OBSERVED":sl?"SL_OBSERVED":"QUOTE");
    append(file,state,{kind,id,atUTC:at.toISOString(),
      quoteTickAtUTC:quote.tickAt,bid:quote.bid,ask:quote.ask,
      markR:Number(mark.toFixed(5))});
    appended++;
  }
  return appended;
}
export function outcomeSummary(state,candidates,at=new Date()){
  if(!state)return null;
  const summary={
    version:OUTCOME_VERSION,
    mode:"SAMPLED_QUOTE_RESEARCH_ONLY",
    horizonMinutes:60,maxGapSeconds:OUTCOME_MAX_GAP_MS/1000,
    sampledIntervalSeconds:15,realizedPnlAvailable:false,
    results:[],counts:{NOT_MONITORED:0,OBSERVING:0,
      TP_OBSERVED:0,SL_OBSERVED:0,TIME_LIMIT:0,DATA_GAP:0},
  };
  for(const candidate of candidates.slice(-40)){
    const stateRow=state.index.get(candidate.id);
    let status=stateRow?(stateRow.finished?stateRow.lastKind:"OBSERVING"):
      "NOT_MONITORED";
    if(!Object.hasOwn(summary.counts,status))status="NOT_MONITORED";
    summary.counts[status]++;
    summary.results.push({
      id:candidate.id,side:candidate.side,pattern:candidate.pattern,
      observedAtUTC:candidate.observedAtUTC,
      status,atUTC:stateRow?.lastAt??null,
      grossQuoteR:stateRow?.markR??null,
    });
  }
  return summary;
}
