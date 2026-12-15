import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {validateCloudIdxDailySnapshot} from "@/lib/cloud-idx-daily-snapshot";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const h={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:h});
export async function GET(){
  try{
    const db=await createClient();
    const {data:user,error:authError}=await db.auth.getUser();
    if(authError||!user.user)return json({ok:false,code:"AUTH_REQUIRED"},401);
    const {data,error}=await db.from("cloud_idx_daily_research_scan")
      .select("run_date,status,generated_at,report").eq("id",1).maybeSingle();
    if(error)return json({ok:false,code:"CLOUD_IDX_UNAVAILABLE"},503);
    const snapshot=validateCloudIdxDailySnapshot(data,new Date());
    return json({ok:true,version:"IDX_DAILY_CLOUD_V1",
      snapshot,
      source:"EODHD_END_OF_DAY",market:"IDX",
      realTimeQuote:false,tradeReady:false,automaticOrders:false});
  }catch{
    return json({ok:false,code:"CLOUD_IDX_UNAVAILABLE",
      tradeReady:false,automaticOrders:false},503);
  }
}
