/**
 * Server-only optional EODHD economic-event connector.
 * This reuses a preexisting account key; never obtains extra paid access.
 * API payload has forecast/previous/actual but no guarantee of release-
 * second latency, official verification or real-time consensus snapshot.
 */
import {parseEodhdCpiObservations,type EconObservation} from "./gold-core-cpi-lens.ts";
import type {UsMacroCalendar} from "./us-macro-high-impact.ts";
import {fetchOfficialUsCalendar} from "./us-official-macro.ts";
import {buildCoreCpiNewsLens,type CpiLens} from "./gold-core-cpi-lens.ts";
let cached: {until:number;report:CpiLens}|null=null;
let inflight:Promise<CpiLens>|null=null;
const oneDay=86400_000;
async function fetchEodhdWindow(
  token:string,from:string,to:string,fetcher:typeof fetch,
):Promise<unknown[]>{
  const url=new URL("https://eodhd.com/api/economic-events");
  url.searchParams.set("api_token",token);
  url.searchParams.set("fmt","json");
  url.searchParams.set("country","US");
  url.searchParams.set("from",from);
  url.searchParams.set("to",to);
  url.searchParams.set("limit","500");
  const res=await fetcher(url.toString(),{
    method:"GET",redirect:"error",cache:"no-store",
    headers:{Accept:"application/json"},signal:AbortSignal.timeout(9000),
  });
  if([401,402,403].includes(res.status))throw Error("ECONOMIC_EVENTS_NOT_ENTITLED");
  if(res.status===429)throw Error("ECONOMIC_EVENTS_QUOTA");
  if(!res.ok)throw Error("ECONOMIC_EVENTS_UNAVAILABLE");
  if(!(res.headers.get("content-type")??"").toLowerCase().includes("json")||
     Number(res.headers.get("content-length")??0)>600000)
    throw Error("ECONOMIC_EVENTS_FORMAT");
  const text=await res.text();
  if(text.length>600000)throw Error("ECONOMIC_EVENTS_OVERSIZE");
  const payload:unknown=JSON.parse(text);
  if(!Array.isArray(payload)||payload.length>=500)throw Error("ECONOMIC_EVENTS_TRUNCATED");
  return payload;
}
async function resolve(now:Date,fetcher:typeof fetch):Promise<CpiLens>{
  const token=process.env.EODHD_API_TOKEN?.trim();
  // Official schedule and optional provider can load concurrently.
  // Long BLS fallback requests must not compound EODHD latency.
  const officialPromise=fetchOfficialUsCalendar(now,fetcher)
    .catch(()=>null as UsMacroCalendar|null);
  if(!token||token.toLowerCase()==="demo"||token.length<8)
    return buildCoreCpiNewsLens([],await officialPromise,now,
      "Token Economic Events EODHD tidak tersedia. Tidak menggunakan angka dari video.");
  const start=new Date(+now-38*oneDay).toISOString().slice(0,10);
  const mid=new Date(+now-oneDay).toISOString().slice(0,10);
  const end=new Date(+now+39*oneDay).toISOString().slice(0,10);
  try{
    const [pages,official]=await Promise.all([
      Promise.all([
        fetchEodhdWindow(token,start,mid,fetcher),
        fetchEodhdWindow(token,mid,end,fetcher),
      ]),
      officialPromise,
    ]);
    const observations:EconObservation[]=parseEodhdCpiObservations(
      pages.flat(),now);
    return buildCoreCpiNewsLens(observations,official,now);
  }catch{
    return buildCoreCpiNewsLens([],await officialPromise,now,
      "Economic Events EODHD tidak dapat diakses (hak paket, kuota, jaringan, atau format). Tidak ada forecast/actual yang diasumsikan.");
  }
}
export async function getCoreCpiNewsLens(
  now:Date=new Date(),fetcher:typeof fetch=fetch,
):Promise<CpiLens>{
  if(!Number.isFinite(+now))throw Error("Invalid time");
  if(fetcher!==fetch)return resolve(now,fetcher); // deterministic tests
  if(cached&&cached.until>+now)return cached.report;
  if(!inflight)inflight=resolve(now,fetcher).finally(()=>{inflight=null;});
  const report=await inflight;
  // Bounded polling near release, avoiding per-user runaway EODHD requests.
  const ms=report.minutesToRelease===null?10*60_000:
    Math.abs(report.minutesToRelease)<60?90_000:10*60_000;
  cached={until:+now+ms,report};
  return report;
}
