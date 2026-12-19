/**
 * Signed, per-account discovery cache.
 *
 * app_settings is an RLS-protected USER-writable table. Treat cached JSON
 * as untrusted even when its user_id matches: someone could write a fake
 * "BUY / Fundamental PASS" into their own settings. Sign server-generated
 * snapshots using the existing server-only EODHD token; never reveal the
 * signature key to the browser. Rotating the token invalidates old caches.
 */
import {createHmac,timingSafeEqual} from "node:crypto";
import type {AutomaticIdxDiscoveryResponse} from "../app/api/market/discover/route.ts";

export const DISCOVERY_CACHE_KIND="IDX_SIGNED_DISCOVERY_CACHE_V2_SUPPORT_ONLY";
export const DISCOVERY_CACHE_TTL_MS=30*60_000;
type SignedEnvelope={
  kind:typeof DISCOVERY_CACHE_KIND;
  data:AutomaticIdxDiscoveryResponse;
  signature:string;
};
const record=(v:unknown):v is Record<string,unknown>=>
  !!v&&typeof v==="object"&&!Array.isArray(v);
const validSecret=(secret:string|undefined):secret is string=>
  typeof secret==="string"&&secret.trim().length>=8&&secret.trim().toLowerCase()!=="demo";
const money=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n);
/** JSONB can reorder object keys on storage. Sign canonical JSON, not insertion order. */
export function canonicalIdxCacheJson(value:unknown,depth=0):string {
  if(depth>32)throw Error("Cache nesting too deep");
  if(value===null||typeof value==="string"||typeof value==="boolean")
    return JSON.stringify(value);
  if(typeof value==="number"&&Number.isFinite(value))return JSON.stringify(value);
  if(Array.isArray(value))return "["+value.map(v=>canonicalIdxCacheJson(v,depth+1)).join(",")+"]";
  if(record(value))return "{"+Object.keys(value).sort().map(key=>
    JSON.stringify(key)+":"+canonicalIdxCacheJson(value[key],depth+1)).join(",")+"}";
  throw Error("Non-JSON cache value");
}
function mac(uid:string,secret:string,content:string){
  return createHmac("sha256",secret).update("IDX_DISCOVERY_CACHE_V2_SUPPORT_ONLY\0"+
    uid+"\0"+content).digest("hex");
}
function validReport(raw:unknown,now:number,ttlMs:number):raw is AutomaticIdxDiscoveryResponse{
  if(!record(raw)||raw.version!=="IDX_AUTODISCOVERY_V2"||
     typeof raw.generatedAt!=="string"||raw.generatedAt.length>40||
     !["EODHD_SCREENER","CURATED_IDX_SAMPLE"].includes(String(raw.mode))||
     !["EODHD_SCREENER","CURATED_TICKER_LIST"].includes(String(raw.source))||
     !Array.isArray(raw.candidates)||raw.candidates.length>8||
     !Array.isArray(raw.topBuys)||raw.topBuys.length>5||
     !Array.isArray(raw.errors)||raw.errors.length>8||
     !Array.isArray(raw.notes)||raw.notes.length>12||
     !record(raw.funnel)||
     typeof raw.testedCount!=="number"||
     !Number.isSafeInteger(raw.testedCount)||raw.testedCount<0||
     typeof raw.candidateUniverseCount!=="number"||
     !Number.isSafeInteger(raw.candidateUniverseCount)||
     raw.candidateUniverseCount<0||
     raw.testedCount!==raw.candidates.length||
     raw.candidateUniverseCount<raw.testedCount||
     !money(raw.providerCreditsPerDiscovery)||
     !money(raw.priceHistoryRequests)||
     !money(raw.fundamentalRequests))return false;
  const f=raw.funnel;
  const metrics=["universeSelected","historyAnalyzed","technicalEligible",
    "fundamentalsPassed","fundamentalsUnavailable",
    "finalEligible","shortlisted"] as const;
  if(metrics.some(k=>typeof f[k]!=="number"||
    !Number.isSafeInteger(f[k])||(f[k] as number)<0))return false;
  const get=(k:typeof metrics[number])=>f[k] as number;
  if(get("universeSelected")>8||
     get("historyAnalyzed")!==raw.candidates.length||
     get("universeSelected")<get("historyAnalyzed")||
     get("technicalEligible")>get("historyAnalyzed")||
     get("fundamentalsPassed")>get("technicalEligible")||
     get("fundamentalsUnavailable")>get("technicalEligible")||
     get("finalEligible")>get("fundamentalsPassed")||
     get("shortlisted")!==raw.topBuys.length||
     get("shortlisted")>get("finalEligible"))return false;
  const time=Date.parse(raw.generatedAt);
  if(!Number.isFinite(time)||time>now||now-time>=ttlMs)return false;
  const symbols=new Set<string>();
  const entries=new Map<string,unknown>();
  for(const candidate of raw.candidates){
    if(!record(candidate)||typeof candidate.symbol!=="string"||
       !/^[A-Z0-9]{2,7}$/.test(candidate.symbol)||
       symbols.has(candidate.symbol)||!record(candidate.summary)||
       !money(candidate.summary.close)||candidate.summary.close<=0||
       typeof candidate.eligibleBuy!=="boolean"||
       !money(candidate.score)||candidate.score<0||candidate.score>100||
       !Array.isArray(candidate.eligibilityReasons)||
       !record(candidate.fundamentals)&&candidate.fundamentals!==null)
       return false;
    symbols.add(candidate.symbol);
    entries.set(candidate.symbol,candidate);
    if(candidate.eligibleBuy&&(
      !record(candidate.fundamentals)||
      candidate.fundamentals.status!=="PASS"||
      candidate.summary.decision!=="BUY"||
      candidate.summary.close<=50||
      candidate.summary.recentQuality!=="NO_FLAGS"||
      candidate.summary.staleByCalendarDays!==false||
      !money(candidate.summary.entry)||
      candidate.summary.entry>=candidate.summary.close||
      candidate.summary.entry<candidate.summary.close*0.92||
      !money(candidate.summary.stopLoss)||
      candidate.summary.stopLoss>=candidate.summary.entry||
      !money(candidate.summary.takeProfit1)||
      candidate.summary.takeProfit1<=candidate.summary.entry||
      !money(candidate.estimated20DayTurnoverIdr)||
      candidate.estimated20DayTurnoverIdr<1_000_000_000)){
      return false;
    }
  }
  if([...entries.values()].filter(item=>
    (item as Record<string,unknown>).eligibleBuy===true).length!==
    get("finalEligible"))return false;
  const topSeen=new Set<string>();
  for(const item of raw.topBuys){
    if(!record(item)||typeof item.symbol!=="string"||
       !entries.has(item.symbol)||topSeen.has(item.symbol)||
       item.eligibleBuy!==true||!record(item.fundamentals)||
       item.fundamentals.status!=="PASS"||
       JSON.stringify(item)!==JSON.stringify(entries.get(item.symbol)))
      return false;
    topSeen.add(item.symbol);
  }
  return true;
}
export function signIdxDiscoveryCache(
  data:AutomaticIdxDiscoveryResponse,uid:string,secret:string,
):SignedEnvelope{
  if(!validSecret(secret)||typeof uid!=="string"||!uid.trim())
    throw Error("Server-only cache signature key or user missing");
  const json=canonicalIdxCacheJson(JSON.parse(JSON.stringify(data)));
  if(json.length>300_000)throw Error("Discovery report exceeds bounded cache size");
  return {kind:DISCOVERY_CACHE_KIND,data,
    signature:mac(uid,secret,json)};
}
export function verifyIdxDiscoveryCache(
  raw:unknown,uid:string,secret:string|undefined,
  now:number=Date.now(),ttlMs:number=DISCOVERY_CACHE_TTL_MS,
):AutomaticIdxDiscoveryResponse|null{
  if(!validSecret(secret)||!uid||!record(raw)||
     raw.kind!==DISCOVERY_CACHE_KIND||
     typeof raw.signature!=="string"||
     !/^[a-f0-9]{64}$/.test(raw.signature)||
     !Number.isFinite(now)||!Number.isFinite(ttlMs)||ttlMs<=0)
    return null;
  let json:string;
  try{json=canonicalIdxCacheJson(raw.data);}
  catch{return null;}
  if(!json||json.length>300_000)return null;
  const calculated=mac(uid,secret,json);
  if(!timingSafeEqual(Buffer.from(calculated,"hex"),
     Buffer.from(raw.signature,"hex")))return null;
  if(!validReport(raw.data,now,ttlMs))return null;
  return raw.data;
}
