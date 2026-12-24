import {createHmac,timingSafeEqual} from "node:crypto";
import {canonicalIdxCacheJson} from "./idx-discovery-cache.ts";
import type {IdxFundamentalEvaluation} from "./idx-fundamentals.ts";

export const IDX_WATCH_FUNDAMENTAL_KIND="IDX_WATCH_FUNDAMENTAL_V1";
export const IDX_WATCH_FUNDAMENTAL_TTL_MS=24*60*60_000;
export const IDX_WATCH_FUNDAMENTAL_KEY_PREFIX="idx_watch_fundamentals_v1_";

export type WatchFundamentalAudit={
  symbol:string;
  checkedAtUTC:string;
  fundamental:IdxFundamentalEvaluation;
};
type SignedWatchAudit={
  kind:typeof IDX_WATCH_FUNDAMENTAL_KIND;
  data:WatchFundamentalAudit;
  signature:string;
};
const record=(v:unknown):v is Record<string,unknown>=>
  !!v&&typeof v==="object"&&!Array.isArray(v);
function signature(uid:string,symbol:string,secret:string,data:unknown):string{
  return createHmac("sha256",secret).update("IDX_WATCH_FUNDAMENTAL_V1\0"+
    uid+"\0"+symbol+"\0"+canonicalIdxCacheJson(data)).digest("hex");
}
function validEvaluation(x:unknown):x is IdxFundamentalEvaluation{
  if(!record(x)||x.source!=="EODHD_FUNDAMENTALS"||
    !["PASS","FAIL","UNAVAILABLE"].includes(String(x.status))||
    !Array.isArray(x.reasons)||x.reasons.length>20||
    !x.reasons.every(v=>typeof v==="string"&&v.length<=240))return false;
  for(const name of ["roePercent","netMarginPercent","peTrailing",
    "epsIDR","annualNetIncomeGrowthPercent"]){
    const value=x[name];
    if(value!==null&&(typeof value!=="number"||!Number.isFinite(value)))return false;
  }
  return x.financialYear===null||
    (typeof x.financialYear==="string"&&/^\d{4}$/.test(x.financialYear));
}
export function signIdxWatchFundamentalAudit(
  audit:WatchFundamentalAudit,uid:string,secret:string,
):SignedWatchAudit{
  if(!/^[A-Z0-9]{2,7}$/.test(audit.symbol)||!uid||
    !secret||secret==="demo"||secret.length<8||
    !validEvaluation(audit.fundamental)||!Number.isFinite(Date.parse(audit.checkedAtUTC)))
    throw Error("Invalid watch fundamental audit");
  return {kind:IDX_WATCH_FUNDAMENTAL_KIND,data:audit,
    signature:signature(uid,audit.symbol,secret,audit)};
}
export function verifyIdxWatchFundamentalAudit(
  raw:unknown,symbol:string,uid:string,secret:string|undefined,
  now:number=Date.now(),
):WatchFundamentalAudit|null{
  if(!record(raw)||raw.kind!==IDX_WATCH_FUNDAMENTAL_KIND||
    !record(raw.data)||!uid||!secret||secret.length<8||secret==="demo"||
    raw.data.symbol!==symbol||!/^[A-Z0-9]{2,7}$/.test(symbol)||
    typeof raw.signature!=="string"||!/^[0-9a-f]{64}$/.test(raw.signature))
    return null;
  const timestamp=typeof raw.data.checkedAtUTC==="string"
    ?Date.parse(raw.data.checkedAtUTC):NaN;
  if(!Number.isFinite(now)||!Number.isFinite(timestamp)||timestamp>now||
    now-timestamp>=IDX_WATCH_FUNDAMENTAL_TTL_MS||
    !validEvaluation(raw.data.fundamental))
    return null;
  let expected:string;
  try{expected=signature(uid,symbol,secret,raw.data);}
  catch{return null;}
  if(!timingSafeEqual(Buffer.from(raw.signature,"hex"),Buffer.from(expected,"hex")))
    return null;
  return raw.data as WatchFundamentalAudit;
}
