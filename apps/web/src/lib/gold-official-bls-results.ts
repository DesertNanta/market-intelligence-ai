/**
 * Government BLS published monthly time-series data, **not** an economic
 * calendar, forecast, consensus snapshot, point-in-time news wire, or trade
 * signal. BLS public API v1 works without any paid registration.
 *
 * The API returns latest/revised observations without first-publication time.
 * Never infer that a value was known before the release or that a revision
 * was the original market-moving "actual".
 */
export const BLS_SERIES={
  HEADLINE_CPI:"CUSR0000SA0",
  CORE_CPI:"CUSR0000SA0L1E",
  HEADLINE_PPI:"WPSFD4",
  NONFARM_PAYROLL:"CES0000000001",
  UNEMPLOYMENT:"LNS14000000",
} as const;
export type BlsMetric="HEADLINE_CPI_MOM"|"CORE_CPI_MOM"|"HEADLINE_PPI_MOM"|
  "NONFARM_PAYROLL_CHANGE_K"|"UNEMPLOYMENT_RATE";
export type BlsResultItem={
  metric:BlsMetric;label:string;period:string;value:number;unit:string;
  method:"PUBLISHED_PRESS_RELEASE_MONTHLY_CHANGE"|"SEASONALLY_ADJUSTED_INDEX_MONTHLY_CHANGE"|
    "SEASONALLY_ADJUSTED_EMPLOYMENT_MONTHLY_CHANGE"|"PUBLISHED_RATE";
  seriesId:string;
};
export type BlsOfficialRelease={
  version:"BLS_PUBLISHED_SERIES_V1";
  status:"AVAILABLE"|"PARTIAL"|"PERIOD_MISSING";
  period:string;
  retrievedAtUTC:string;
  items:BlsResultItem[];
  disclaimer:string;
  source?:"BLS_PUBLIC_API_V1"|"BLS_OFFICIAL_PRESS_RELEASE";
};
export type BlsQueryData=Map<string,Map<string,number>>;
const num=(x:unknown):number|null=>{
  if(typeof x!=="string"&&!((typeof x==="number")&&Number.isFinite(x)))
    return null;
  const s=String(x).trim();
  if(!/^-?\d+(?:\.\d{1,6})?$/.test(s))return null;
  const n=Number(s);return Number.isFinite(n)&&n>=0&&n<=1e9?n:null;
};
const periodMonth=(p:unknown,y:unknown)=>{
  if(typeof p!=="string"||!/^M(?:0[1-9]|1[0-2])$/.test(p)||
    typeof y!=="string"||!/^20\d{2}$/.test(y))return null;
  return y+"-"+p.slice(1);
};
const shiftMonth=(period:string,delta:number):string=>{
  if(!/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(period))throw Error("INVALID_PERIOD");
  const [year,month]=period.split("-").map(Number);
  const date=new Date(Date.UTC(year,month-1+delta,1));
  return date.toISOString().slice(0,7);
};
const safeRound=(v:number,places:number)=>Number(v.toFixed(places));

/** The series are keyed by exact IDs to prevent payload confusion. */
export function parseBlsTimeseriesPayload(raw:unknown,now:Date):BlsQueryData{
  if(!Number.isFinite(now.getTime()))throw Error("BLS_INVALID_CLOCK");
  if(typeof raw!=="object"||raw===null||Array.isArray(raw))
    throw Error("BLS_INVALID_PAYLOAD");
  const r=raw as Record<string,unknown>;
  if(r.status!=="REQUEST_SUCCEEDED"||
    typeof r.Results!=="object"||r.Results===null||
    !Array.isArray((r.Results as Record<string,unknown>).series))
    throw Error("BLS_NOT_AVAILABLE");
  const series=(r.Results as {series:unknown[]}).series;
  if(series.length<1||series.length>10)throw Error("BLS_INVALID_SERIES");
  const allowed=new Set<string>(Object.values(BLS_SERIES));
  const observed=new Map<string,Map<string,number>>();
  for(const s of series){
    if(typeof s!=="object"||s===null||Array.isArray(s))continue;
    const rec=s as Record<string,unknown>;
    if(typeof rec.seriesID!=="string"||!allowed.has(rec.seriesID)||
      observed.has(rec.seriesID)||!Array.isArray(rec.data)||rec.data.length>60)
      continue;
    const months=new Map<string,number>();
    for(const observation of rec.data){
      if(typeof observation!=="object"||observation===null||
        Array.isArray(observation))continue;
      const obs=observation as Record<string,unknown>;
      const period=periodMonth(obs.period,obs.year);
      const value=num(obs.value);
      if(!period||value===null||period>=now.toISOString().slice(0,7)||
        Number(period.slice(0,4))<now.getUTCFullYear()-2)
        continue;
      // Duplicate periods are ambiguous rather than picking a favorite.
      if(months.has(period)){months.delete(period);continue;}
      months.set(period,value);
    }
    observed.set(rec.seriesID,months);
  }
  if(!observed.size)throw Error("BLS_MISSING_SERIES");
  return observed;
}
export function interpretBlsMonthlyPublishedData(
  series:BlsQueryData,referencePeriod:string,now:Date=new Date(),
):BlsOfficialRelease{
  if(!/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(referencePeriod)||
    !Number.isFinite(now.getTime()))throw Error("BLS_INVALID_PERIOD");
  const previousPeriod=shiftMonth(referencePeriod,-1);
  const out:BlsResultItem[]=[];
  const addIndex=(seriesId:string,metric:BlsMetric,label:string)=>{
    const current=series.get(seriesId)?.get(referencePeriod);
    const previous=series.get(seriesId)?.get(previousPeriod);
    if(current===undefined||previous===undefined||previous<=0||
      current<=0||!Number.isFinite(current/previous))return;
    out.push({metric,label,period:referencePeriod,
      value:safeRound((current/previous-1)*100,3),
      unit:"% m/m, seasonally adjusted",
      method:"SEASONALLY_ADJUSTED_INDEX_MONTHLY_CHANGE",seriesId});
  };
  addIndex(BLS_SERIES.HEADLINE_CPI,"HEADLINE_CPI_MOM","CPI headline m/m");
  addIndex(BLS_SERIES.CORE_CPI,"CORE_CPI_MOM","Core CPI m/m");
  addIndex(BLS_SERIES.HEADLINE_PPI,"HEADLINE_PPI_MOM","PPI final demand m/m");
  const employment=series.get(BLS_SERIES.NONFARM_PAYROLL)?.get(referencePeriod);
  const prior=series.get(BLS_SERIES.NONFARM_PAYROLL)?.get(previousPeriod);
  if(employment!==undefined&&prior!==undefined&&employment>0&&prior>0){
    out.push({metric:"NONFARM_PAYROLL_CHANGE_K",label:"Perubahan NFP",
      period:referencePeriod,value:safeRound(employment-prior,0),
      unit:"ribu pekerjaan, seasonally adjusted",
      method:"SEASONALLY_ADJUSTED_EMPLOYMENT_MONTHLY_CHANGE",
      seriesId:BLS_SERIES.NONFARM_PAYROLL});
  }
  const rate=series.get(BLS_SERIES.UNEMPLOYMENT)?.get(referencePeriod);
  if(rate!==undefined&&rate>=0&&rate<=50){
    out.push({metric:"UNEMPLOYMENT_RATE",label:"Tingkat pengangguran U-3",
      period:referencePeriod,value:safeRound(rate,1),unit:"%, seasonally adjusted",
      method:"PUBLISHED_RATE",seriesId:BLS_SERIES.UNEMPLOYMENT});
  }
  const status: BlsOfficialRelease["status"]=!out.length?"PERIOD_MISSING":
    out.length===5?"AVAILABLE":"PARTIAL";
  return {
    version:"BLS_PUBLISHED_SERIES_V1",status,period:referencePeriod,
    retrievedAtUTC:now.toISOString(),items:out,
    disclaimer:"BLS API publik menyediakan seri bulanan yang dapat direvisi. " +
      "Nilai CPI m/m dan perubahan NFP dihitung dari seri terbaru, bukan " +
      "salinan angka pertama saat news. Tidak tersedia forecast/konsensus " +
      "atau validasi reaksi XAUUSD; bukan sinyal BUY/SELL.",
  };
}

const monthNames=[
  "january","february","march","april","may","june",
  "july","august","september","october","november","december",
] as const;
/** Reject uncertain reference months: release date is NOT observation period. */
export function parseOfficialBlsReferenceMonth(label:string):string|null{
  if(typeof label!=="string"||label.length>170)return null;
  const re=/\bfor\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d{2})\b/i;
  const m=re.exec(label);
  if(!m)return null;
  const index=monthNames.indexOf(m[1].toLowerCase() as typeof monthNames[number]);
  return index<0?null:m[2]+"-"+String(index+1).padStart(2,"0");
}

type Cached={key:string;until:number;fetchedAt:number;series:BlsQueryData};
let cached:Cached|null=null;
let inFlight:Promise<BlsQueryData>|null=null;
async function requestBls(now:Date,fetcher:typeof fetch):Promise<BlsQueryData>{
  const res=await fetcher("https://api.bls.gov/publicAPI/v1/timeseries/data/",{
    method:"POST",redirect:"error",cache:"no-store",
    headers:{"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify({
      seriesid:Object.values(BLS_SERIES),
      startyear:String(now.getUTCFullYear()-1),
      endyear:String(now.getUTCFullYear()),
    }),
    signal:AbortSignal.timeout(9_000),
  });
  if(!res.ok||!(res.headers.get("content-type")??"").toLowerCase().includes("json")||
    Number(res.headers.get("content-length")??0)>250_000)
    throw Error("BLS_PROVIDER_UNAVAILABLE");
  const text=await res.text();
  if(text.length>250_000)throw Error("BLS_TOO_LARGE");
  return parseBlsTimeseriesPayload(JSON.parse(text) as unknown,now);
}
/** Explicit user-triggered fetch, shared 4h module cache to limit BLS v1 quota.
 * If BLS denies the request, do NOT substitute EODHD or fabricated results.
 */
export async function getOfficialBlsPublishedData(
  referencePeriod:string,now:Date=new Date(),fetcher:typeof fetch=fetch,
  hotRelease=false,
):Promise<BlsOfficialRelease>{
  if(!/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(referencePeriod))
    throw Error("BLS_INVALID_PERIOD");
  const year=now.getUTCFullYear();
  const key=String(year);
  if(fetcher!==fetch){
    return interpretBlsMonthlyPublishedData(await requestBls(now,fetcher),
      referencePeriod,now);
  }
  if(cached&&cached.key===key&&cached.until>now.getTime()&&
    (!hotRelease||now.getTime()-cached.fetchedAt<20*60_000))
    return interpretBlsMonthlyPublishedData(cached.series,referencePeriod,now);
  if(!inFlight)inFlight=requestBls(now,fetcher).finally(()=>{inFlight=null;});
  const series=await inFlight;
  cached={key,fetchedAt:now.getTime(),
    until:now.getTime()+(hotRelease?20*60_000:4*3600_000),series};
  return interpretBlsMonthlyPublishedData(series,referencePeriod,now);
}
