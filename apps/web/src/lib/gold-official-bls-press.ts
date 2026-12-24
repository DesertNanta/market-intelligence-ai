/**
 * Free first-party BLS News Release headline parser, as a fallback to the
 * (often later-updated) BLS time-series API. Never treats a prior release as
 * the result of an upcoming CPI/PPI event: the reference month must match
 * the official schedule exactly. Content may be corrected after publication.
 */
import type {BlsOfficialRelease,BlsResultItem} from "./gold-official-bls-results.ts";

export type PressKind="CPI"|"PPI";
const urls={
  CPI:"https://www.bls.gov/news.release/cpi.nr0.htm",
  PPI:"https://www.bls.gov/news.release/ppi.nr0.htm",
} as const;
const names=[
  "january","february","march","april","may","june",
  "july","august","september","october","november","december",
];
const MAX_LENGTH=850_000;
const number=(v:string)=>Number(v);
const signed=(verb:string,raw:string)=>{
  const n=number(raw);
  if(!Number.isFinite(n)||n<0||n>30)return null;
  if(/fell|decreased|declined/i.test(verb))return -n;
  return n;
};
const simpleText=(html:string)=>{
  const without=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
    .replace(/<[^>]+>/g," ")
    .replace(/&nbsp;|&#160;/gi," ")
    .replace(/&ndash;|&#8211;/gi,"–")
    .replace(/&mdash;|&#8212;/gi,"—")
    .replace(/&amp;/gi,"&")
    .replace(/\s+/g," ").trim();
  return without;
};
type PublishedMetric="HEADLINE_CPI_MOM"|"CORE_CPI_MOM"|"HEADLINE_PPI_MOM";
function metric(
  text:string,kind:PressKind,month:string
):Array<{metric:PublishedMetric;value:number;label:string;seriesId:string}>{
  const run=(pre:string,post:string)=>{
    const re=new RegExp(pre+
      "\\s+(rose|increased|advanced|fell|decreased|declined)\\s+"+
      "(\\d+(?:\\.\\d{1,3})?)\\s+percent\\s+"+
      post,"i");
    const m=re.exec(text);
    if(m)return signed(m[1],m[2]);
    const unchanged=new RegExp(pre+"\\s+was unchanged\\s+"+post,"i");
    return unchanged.test(text)?0:null;
  };
  const monthExpr=month+"\\b";
  const out:Array<{metric:PublishedMetric;value:number;label:string;seriesId:string}>=[];
  if(kind==="CPI"){
    const headline=run("The Consumer Price Index for All Urban Consumers\\s*\\(CPI-U\\)",
      "[\\s\\S]{0,120}?\\bin\\s+"+monthExpr);
    if(headline!==null)out.push({metric:"HEADLINE_CPI_MOM",
      value:headline,label:"CPI headline m/m",seriesId:"BLS_CPI_NEWS_RELEASE"});
    const core=run("The index for all items less food and energy",
      "[\\s\\S]{0,120}?\\bin\\s+"+monthExpr);
    if(core!==null)out.push({metric:"CORE_CPI_MOM",
      value:core,label:"Core CPI m/m",seriesId:"BLS_CPI_NEWS_RELEASE"});
  }else{
    const headline=run("The Producer Price Index for final demand",
      "\\bin\\s+"+monthExpr+"\\s*,?\\s*seasonally adjusted");
    if(headline!==null)out.push({metric:"HEADLINE_PPI_MOM",
      value:headline,label:"PPI final demand m/m",seriesId:"BLS_PPI_NEWS_RELEASE"});
  }
  return out;
}

/** Pure parser; exact period, title and positive finite result required. */
export function parseOfficialBlsPressRelease(
  html:string,kind:PressKind,referencePeriod:string,now:Date=new Date(),
):BlsOfficialRelease|null{
  if(!Number.isFinite(now.getTime())||!/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(referencePeriod)||
    typeof html!=="string"||html.length>MAX_LENGTH||html.length<120)
    return null;
  const [year,monthNo]=referencePeriod.split("-").map(Number);
  const month=names[monthNo-1];
  if(!month)return null;
  const text=simpleText(html);
  const title=kind==="CPI"?
    "CONSUMER PRICE INDEX":"PRODUCER PRICE INDEXES";
  const heading=new RegExp("\\b"+title+"\\s*[-–—]\\s*"+
    month+"\\s+"+year+"\\b","i");
  // BLS pages include long navigation/header content before the release.
  // Search the bounded official text for the exact dated headline, then read
  // ONLY its following 14k characters to avoid unrelated historical tables.
  const found=heading.exec(text);
  if(!found||found.index>80_000)return null;
  const observations=metric(text.slice(found.index,found.index+14_000),kind,month);
  if(!observations.length)return null;
  const items:BlsResultItem[]=observations.map(v=>({
    metric:v.metric,label:v.label,period:referencePeriod,value:v.value,
    seriesId:v.seriesId,unit:"% m/m, seasonally adjusted",
    method:"PUBLISHED_PRESS_RELEASE_MONTHLY_CHANGE",
  }));
  return {
    version:"BLS_PUBLISHED_SERIES_V1",
    status:"PARTIAL",period:referencePeriod,
    retrievedAtUTC:now.toISOString(),items,
    source:"BLS_OFFICIAL_PRESS_RELEASE",
    disclaimer:"BLS official news release summary for "+referencePeriod+
      "; the published page can be corrected later. Forecast and market reaction"+
      " are not included. Do not treat this as the original event-time snapshot"+
      " or an executable XAUUSD BUY/SELL order.",
  };
}
type CachedPress={until:number;value:BlsOfficialRelease|null};
const pressCache=new Map<string,CachedPress>();
/** Fixed approved BLS URLs only, no user-controlled URL or token. */
export async function fetchOfficialBlsPressRelease(
  kind:PressKind,referencePeriod:string,now:Date=new Date(),
  fetcher:typeof fetch=fetch,
):Promise<BlsOfficialRelease|null>{
  if(!/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(referencePeriod)||
    !Number.isFinite(now.valueOf()))throw Error("INVALID_PRESS_PERIOD");
  const key=kind+":"+referencePeriod;
  const cached=pressCache.get(key);
  if(fetcher===fetch&&cached&&cached.until>now.valueOf())return cached.value;
  const response=await fetcher(urls[kind],{
    method:"GET",redirect:"error",cache:"no-store",
    headers:{Accept:"text/html"},
    signal:AbortSignal.timeout(8500),
  });
  if(!response.ok||Number(response.headers.get("content-length")??0)>MAX_LENGTH)
    throw Error("BLS_PRESS_UNAVAILABLE");
  const raw=await response.text();
  const value=parseOfficialBlsPressRelease(raw,kind,referencePeriod,now);
  if(fetcher===fetch){
    pressCache.set(key,{value,until:now.valueOf()+(value?30:5)*60_000});
    // Restrict memory footprint across multiple publication months.
    if(pressCache.size>8)pressCache.delete(pressCache.keys().next().value!);
  }
  return value;
}
