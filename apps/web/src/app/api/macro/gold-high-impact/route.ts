import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {fetchOfficialUsCalendar} from "@/lib/us-official-macro";
import {fetchUsMacroCalendar} from "@/lib/us-macro-provider";
import {buildGoldHighImpactNewsHub,type GoldNewsHub} from "@/lib/gold-high-impact-hub";
import type {UsMacroCalendar} from "@/lib/us-macro-high-impact";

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
  return buildGoldHighImpactNewsHub(
    official.status==="fulfilled"?official.value:noData("OFFICIAL_BLS_FED",now),
    provider.status==="fulfilled"?provider.value:noData("EODHD_ECONOMIC_EVENTS",now),
    now,
  );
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
        data.officialCalendarStatus==="AVAILABLE"?10:5)*60_000};
    }
    return json({ok:true,data:cached.data,
      sources:["OFFICIAL_BLS_FED_BEA_CENSUS","OPTIONAL_EODHD_ECONOMIC_EVENTS"],
      verifiedActualRelease:false,brokerQuoteLive:false,
      tradeReady:false,automaticOrders:false});
  }catch{
    return json({ok:false,code:"NEWS_HUB_UNAVAILABLE",
      tradeReady:false,automaticOrders:false},503);
  }
}
