import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers});
/**
 * A single owner-scoped, read-only RPC combines private delivery outcomes,
 * public watch statuses, selected macro reminders and cloud source health.
 * No bot token, chat identifier, HTTP body, request URL or raw error is exposed.
 */
export async function GET(){
  try{
    const db=await createClient();
    const {data,error:authError}=await db.auth.getUser();
    if(authError||!data.user)
      return json({ok:false,code:"AUTH_REQUIRED"},401);
    const {data:report,error}=await db.rpc("cloud_notification_history",{p_limit:40});
    if(error||!report||typeof report!=="object"||
       (report as Record<string,unknown>).authenticated!==true)
      return json({ok:false,code:"AUDIT_UNAVAILABLE",
        message:"Riwayat notifikasi tidak dapat diverifikasi."},503);
    const out=report as Record<string,unknown>;
    if(!Array.isArray(out.items)||!Array.isArray(out.jobs)||
       !out.summary||!out.privacy||out.privacy!=="OWNER_ONLY_NO_SECRETS")
      return json({ok:false,code:"INVALID_AUDIT_REPORT"},503);
    return json({ok:true,version:"CLOUD_ALERT_AUDIT_V1",
      report,tradeReady:false,automaticOrders:false,brokerPrices:false});
  }catch{
    return json({ok:false,code:"AUDIT_UNAVAILABLE",
      message:"Tidak dapat memeriksa riwayat notifikasi."},503);
  }
}
