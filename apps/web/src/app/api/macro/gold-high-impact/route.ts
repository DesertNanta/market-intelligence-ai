import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {fetchOfficialUsCalendar} from "@/lib/us-official-macro";
import {fetchUsMacroCalendar} from "@/lib/us-macro-provider";
import {buildGoldHighImpactNewsHub,type GoldNewsHub} from "@/lib/gold-high-impact-hub";
import type {UsMacroCalendar} from "@/lib/us-macro-high-impact";
import {getOfficialBlsPublishedData,parseOfficialBlsReferenceMonth,
  type BlsOfficialRelease} from "@/lib/gold-official-bls-results";
import {fetchOfficialBlsPressRelease} from "@/lib/gold-official-bls-press";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const headers={"Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff"} as const;
const json=(payload:unknown,status=200)=>NextResponse.json(payload,{status,headers});
type Cached={until:number;data:GoldNewsHub};
let cached:Cached|null=null;
let inflight:Promise<GoldNewsHub>|null=null;
const noData=(source:UsMacroCalendar["source"],now:Date):UsMacroCalendar=>({
  source,status:"UNAVAILABLE",fetchedAtUTC:now.toISOString(),
  fromUTC:now.toISOString(),throughUTC:now.toISOString(),
  events:[],reason:"Sumber belum dapat diverifikasi.",
});
async function resolve(now:Date):Promise<GoldNewsHub>{
  // BLS/Fed/BEA/Census provide only schedule, NOT forecast/actual.
  // The existing EODHD key may not entitle the Economic Events endpoint.
  const [official,provider]=await Promise.allSettled([
    fetchOfficialUsCalendar(now),
    fetchUsMacroCalendar(process.env.EODHD_API_TOKEN,now),
  ]);
  const officialData=official.status==="fulfilled"?official.value:
    noData("OFFICIAL_BLS_FED",now);
  const providerData=provider.status==="fulfilled"?provider.value:
    noData("EODHD_ECONOMIC_EVENTS",now);
  // Fetch BLS official published monthly observations for recent CPI/PPI
  // without an extra paid feed. Never assume calendar = actual. The first
  // publication may differ from revised data in this public time-series.
  const eligible=officialData.events.filter(e=>
    (e.kind==="CPI"||e.kind==="PPI")&&
    !e.allDayEastern&&
    Date.parse(e.atUTC)<=now.getTime()-2*60_000&&
    Date.parse(e.atUTC)>=now.getTime()-45*86400_000);
  const periods=[...new Set(eligible.map(e=>
    parseOfficialBlsReferenceMonth(e.label)).filter((x):x is string=>x!==null))]
    .slice(-2);
  const published:BlsOfficialRelease[]=[];
  for(const period of periods){
    const releases=eligible.filter(e=>parseOfficialBlsReferenceMonth(e.label)===period)
      .filter(e=>e.kind==="CPI"||e.kind==="PPI");
    const hot=releases.some(e=>now.getTime()-Date.parse(e.atUTC)<4*3600_000);
    // Prefer the original official release summary when the reference period
    // matches. A web page still showing the previous month MUST NOT be used.
    for(const release of releases){
      try{
        const press=await fetchOfficialBlsPressRelease(
          release.kind as "CPI"|"PPI",period,now);
        if(press)published.push(press);
      }catch{/* Primary source can deny automated access; try public API. */}
    }
    const have=published.some(x=>x.period===period);
    if(!have&&releases.some(e=>now.getTime()-Date.parse(e.atUTC)>=45*60_000)){
      try{published.push(await getOfficialBlsPublishedData(period,now,fetch,hot));}
      catch{/* No fabricated actual on unavailable API. */}
    }
  }
  return buildGoldHighImpactNewsHub(officialData,providerData,now,published);
}

/** Single authenticated multi-news hub. No new subscription, no fake actual. */
export async function GET(){
  try{
    const db=await createClient();
    const {data,error}=await db.auth.getUser();
    if(error||!data.user)
      return json({ok:false,code:"AUTH_REQUIRED",
        tradeReady:false,automaticOrders:false},401);
  }catch{
    return json({ok:false,code:"AUTH_REQUIRED",
      tradeReady:false,automaticOrders:false},401);
  }
  const now=new Date();
  try{
    if(!cached||cached.until<=now.getTime()){
      if(!inflight)inflight=resolve(now).finally(()=>{inflight=null;});
      const data=await inflight;
      cached={data,until:now.getTime()+(
        data.events.some(e=>e.phase==="BLACKOUT")?1:3)*60_000};
    }
    return json({ok:true,data:cached.data,
      sources:["OFFICIAL_BLS_FED_BEA_CENSUS","OPTIONAL_EODHD_ECONOMIC_EVENTS"],
      verifiedActualRelease:false,brokerQuoteLive:false,
      publishedBlsSeriesStatus:cached.data.blsPublishedStatus,
      tradeReady:false,automaticOrders:false});
  }catch{
    return json({ok:false,code:"NEWS_HUB_UNAVAILABLE",
      tradeReady:false,automaticOrders:false},503);
  }
}
