import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {assessCloudAlertHealth} from "@/lib/cloud-alert-health";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});

/** Owner scoped operational health. No tokens, chat IDs, user emails or broker signals. */
export async function GET(){
  try{
    const db=await createClient();
    const {data:user,error:authError}=await db.auth.getUser();
    if(authError||!user.user)return json({ok:false,code:"AUTH_REQUIRED"},401);
    const uid=user.user.id,now=new Date();
    const [
      quotes,prefs,momentum,watches,receipts,news
    ]=await Promise.all([
      db.from("cloud_gold_spot_quotes")
        .select("observed_at,received_at,price_usd_oz")
        .order("observed_at",{ascending:false}).limit(2),
      db.from("cloud_telegram_alert_prefs")
        .select("enabled,momentum_enabled").eq("user_id",uid).maybeSingle(),
      db.from("cloud_gold_momentum_state")
        .select("state,source_observed_at,change_pct,sample_count,explanation,evaluated_at")
        .eq("id",1).maybeSingle(),
      db.from("cloud_gold_price_watches")
        .select("status").eq("user_id",uid).in("status",["ACTIVE","TRIGGERED"])
        .limit(25),
      db.from("cloud_alert_delivery_receipts")
        .select("source,state,queued_at,sent_at,updated_at")
        .eq("user_id",uid).order("queued_at",{ascending:false}).limit(12),
      db.from("cloud_us_macro_reminders")
        .select("status").eq("user_id",uid)
        .in("status",["ARMED","INFLIGHT","RETRY","SENT"])
        .limit(30),
    ]);
    // Deliberate failure, not green status, if any independent check fails.
    if([quotes.error,prefs.error,momentum.error,watches.error,receipts.error,news.error]
      .some(Boolean))
      return json({ok:false,code:"CLOUD_HEALTH_UNAVAILABLE",
        message:"Satu atau lebih sumber diagnostik gagal dibaca."},503);
    const health=assessCloudAlertHealth({
      latestQuote:quotes.data?.[0]??null,
      previousQuote:quotes.data?.[1]??null,
      prefs:prefs.data??null,
      momentum:momentum.data??null,
      watches:watches.data??[],
      receipts:receipts.data??[],
      news:news.data??[],
    },now);
    return json({ok:true,version:"CLOUD_ALERT_HEALTH_V1",checkedAt:now.toISOString(),
      ...health,provider:"gold-api.com",brokerFeed:false,
      tradeReady:false,automaticOrders:false});
  }catch{
    return json({ok:false,code:"CLOUD_HEALTH_UNAVAILABLE"},503);
  }
}
