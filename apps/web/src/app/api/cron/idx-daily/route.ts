import {NextResponse,type NextRequest} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {calculateCloudIdxDailyResearch,
  type CloudIdxReport} from "@/lib/cloud-idx-daily-research";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(v:unknown,status=200)=>NextResponse.json(v,{headers,status});
const invalid=()=>json({ok:false,code:"UNAUTHORIZED"},401);

/** Vercel Cron invokes production only with Authorization: Bearer $CRON_SECRET.
 * Anonymous browsers, cookies and user auth never authorize expensive scans.
 */
export async function GET(request:NextRequest){
  const secret=process.env.CRON_SECRET;
  const publisher=process.env.IDX_CLOUD_PUBLISH_SECRET;
  const eodhd=process.env.EODHD_API_TOKEN;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!secret||secret.length<40||
    request.headers.get("authorization")!==`Bearer ${secret}`)return invalid();
  if(!publisher||!/^[0-9a-f]{64}$/.test(publisher)||!eodhd||
    !url||!key)return json({ok:false,code:"SERVER_CONFIGURATION_MISSING"},503);
  const now=new Date();
  const weekday=now.getUTCDay();
  // One scheduled UTC 13:00 (WITA 21:00), after BEI close, each day.
  // Weekends skip provider requests entirely.
  if(weekday===0||weekday===6)return json({
    ok:true,skipped:"WEEKEND",tradeReady:false,automaticOrders:false});
  const day=now.toISOString().slice(0,10);
  const db=createClient(url,key,{auth:{persistSession:false,
    autoRefreshToken:false,detectSessionInUrl:false}});
  try{
    const {data:claimed,error:claimError}=await db.rpc("claim_idx_daily_research_scan",{
      p_secret:publisher,p_day:day,
    });
    if(claimError) return json({ok:false,code:"SCAN_CLAIM_UNAVAILABLE"},503);
    if(claimed!==true)return json({ok:true,skipped:"ALREADY_CLAIMED_OR_UNAUTHORIZED",
      tradeReady:false,automaticOrders:false});

    let report:CloudIdxReport;
    try{
      report=await calculateCloudIdxDailyResearch(now);
    }catch{
      report={version:"IDX_DAILY_CLOUD_V1",source:"EODHD",
        generatedAt:now.toISOString(),status:"UNAVAILABLE",mode:"NONE",
        scope:"Tidak ada cakupan saham terverifikasi.",
        selected:0,analyzed:0,technicallyEligible:0,fundamentallyPassed:0,
        fundamentalsRequested:0,errors:0,topCandidates:[],
        note:"Mesin IDX tidak dapat menghitung data yang sah. Tidak ada rekomendasi."};
    }
    const {data:published,error:publishError}=await db.rpc("publish_idx_daily_research_scan",{
      p_secret:publisher,p_payload:report,
    });
    if(publishError||published!==true)
      return json({ok:false,code:"SCAN_PUBLISH_UNAVAILABLE"},503);
    return json({ok:true,published:true,status:report.status,
      selected:report.selected,analyzed:report.analyzed,
      shortlisted:report.topCandidates.length,
      tradeReady:false,automaticOrders:false});
  }catch{
    return json({ok:false,code:"SCAN_UNAVAILABLE"},503);
  }
}
