import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";

export const runtime="nodejs";
export const dynamic="force-dynamic";

const headers={"Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff"} as const;
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers});

/** Authenticated feature health, not a quote/entitlement or broker check.
 * Never send secrets, user IDs, provider tokens, or a trade-ready claim.
 */
export async function GET(){
  let db:Awaited<ReturnType<typeof createClient>>;
  try{
    db=await createClient();
    const {data,error}=await db.auth.getUser();
    if(error||!data.user)return json({ok:false,code:"AUTH_REQUIRED",
      message:"Silakan login kembali."},401);
  }catch{
    return json({ok:false,code:"AUTH_REQUIRED",
      message:"Sesi tidak dapat diverifikasi."},401);
  }
  let status="UNAVAILABLE";
  let lastAttemptAt:string|null=null;
  let generatedAt:string|null=null;
  let databaseReadable=false;
  try{
    const {data,error}=await db.from("cloud_idx_daily_research_scan")
      .select("status,last_attempt_at,generated_at").eq("id",1).maybeSingle();
    if(!error){
      databaseReadable=true;
      status=typeof data?.status==="string"?data.status:"NOT_RUN";
      lastAttemptAt=typeof data?.last_attempt_at==="string"?data.last_attempt_at:null;
      generatedAt=typeof data?.generated_at==="string"?data.generated_at:null;
    }
  }catch{/* Report unavailable rather than asserting the scan ran. */}
  const schedulerReady=Boolean(process.env.CRON_SECRET&&
    process.env.IDX_CLOUD_PUBLISH_SECRET);
  const eodConfigured=Boolean(process.env.EODHD_API_TOKEN?.trim());
  return json({
    ok:true,version:"MARKET_OPERABILITY_V1",checkedAtUTC:new Date().toISOString(),
    eodConfigured,schedulerReady,databaseReadable,
    dailyIdx:{status,lastAttemptAt,generatedAt},
    manualStockLookup:"AVAILABLE_AS_ACTION",
    liveBrokerFeed:false,providerEntitlementVerified:false,
    automaticOrders:false,tradeReady:false,
  });
}
