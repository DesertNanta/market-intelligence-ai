import {NextResponse,type NextRequest} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {fetchOfficialUsCalendar} from "@/lib/us-official-macro";
import type {UsMacroKind} from "@/lib/us-macro-high-impact";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const h={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(v:unknown,status=200)=>NextResponse.json(v,{headers:h,status});
const columns="id,event_id,kind,source,event_at,status,created_at,sent_at";
const allowed=new Set<UsMacroKind>(["CPI","PPI","NFP","PCE","GDP","RETAIL_SALES","JOLTS","ECI"]);
async function context(){
  try{
    const db=await createClient();
    const {data,error}=await db.auth.getUser();
    return !error&&data.user?{db,userId:data.user.id}:null;
  }catch{return null;}
}
function sameOrigin(request:NextRequest){
  const value=request.headers.get("origin");
  if(!value)return false;
  try{
    const origin=new URL(value),own=new URL(request.url);
    return origin.origin===own.origin&&
      (own.protocol==="https:"||own.hostname==="localhost");
  }catch{return false;}
}
export async function GET(){
  const ctx=await context();
  if(!ctx)return json({ok:false,code:"AUTH_REQUIRED"},401);
  const {data,error}=await ctx.db.from("cloud_us_macro_reminders")
    .select(columns).eq("user_id",ctx.userId)
    .order("event_at",{ascending:true}).limit(30);
  if(error)return json({ok:false,code:"REMINDERS_UNAVAILABLE"},503);
  return json({ok:true,reminders:data??[],readOnly:false,
    tradeReady:false,automaticOrders:false});
}
export async function POST(request:NextRequest){
  const ctx=await context();
  if(!ctx)return json({ok:false,code:"AUTH_REQUIRED"},401);
  if(!sameOrigin(request))return json({ok:false,code:"ORIGIN_FORBIDDEN"},403);
  if(Number(request.headers.get("content-length")??0)>500)
    return json({ok:false,code:"PAYLOAD_TOO_LARGE"},413);
  let body:unknown;
  try{body=await request.json();}catch{return json({ok:false,code:"INVALID_JSON"},400);}
  const eventId=(body as {eventId?:unknown}|null)?.eventId;
  if(typeof eventId!=="string"||eventId.length<8||eventId.length>180||
    !/^(BLS|BEA|CENSUS):[A-Z_]+:20\d{2}-/.test(eventId))
    return json({ok:false,code:"INVALID_EVENT_ID"},422);

  const {data:telegram,error:prefError}=await ctx.db.from("cloud_telegram_alert_prefs")
    .select("enabled").eq("user_id",ctx.userId).maybeSingle();
  if(prefError||!telegram?.enabled)
    return json({ok:false,code:"TELEGRAM_NOT_ENABLED",
      message:"Aktifkan notifikasi Telegram terlebih dahulu."},422);
  const {count,error:limitError}=await ctx.db.from("cloud_us_macro_reminders")
    .select("id",{head:true,count:"exact"}).eq("user_id",ctx.userId)
    .eq("status","ARMED");
  if(limitError)return json({ok:false,code:"REMINDERS_UNAVAILABLE"},503);
  if((count??0)>=10)return json({ok:false,code:"LIMIT_10_REMINDERS"},429);

  const now=new Date();
  // Re-fetch official calendar on the server. Never trust timestamps,
  // forecast, actual, source, or label from the browser.
  const official=await fetchOfficialUsCalendar(now);
  if(!["AVAILABLE","PARTIAL"].includes(official.status))
    return json({ok:false,code:"OFFICIAL_CALENDAR_UNAVAILABLE",
      message:"Jadwal resmi BLS/Fed tidak dapat diverifikasi. Pengingat tidak dibuat."},503);
  const event=official.events.find(e=>e.id===eventId);
  const time=event?Date.parse(event.atUTC):NaN;
  const source=event?.id.split(":")[0];
  if(!event||event.allDayEastern||!allowed.has(event.kind)||
     !["BLS","BEA","CENSUS"].includes(source??"")||
     !Number.isFinite(time)||time<now.getTime()+32*60_000||
     time>now.getTime()+14*86400_000||
     event.country!=="US"||event.actual!==null||event.estimate!==null)
    return json({ok:false,code:"UNVERIFIED_TIMED_EVENT",
      message:"Acara tidak ada di jadwal resmi bertanggal dan berjam yang terverifikasi."},422);
  const {data:old,error:oldError}=await ctx.db.from("cloud_us_macro_reminders")
    .select("id,status").eq("user_id",ctx.userId).eq("event_id",event.id)
    .maybeSingle();
  if(oldError)return json({ok:false,code:"REMINDERS_UNAVAILABLE"},503);
  if(old&&old.status!=="CANCELLED")
    return json({ok:false,code:"ALREADY_SCHEDULED"},409);
  if(old){
    const {data:reactivated,error:rearmError}=await ctx.db
      .from("cloud_us_macro_reminders").update({status:"ARMED"})
      .eq("id",old.id).eq("user_id",ctx.userId).eq("status","CANCELLED")
      .select(columns).single();
    if(rearmError)return json({ok:false,code:"REARM_FAILED"},503);
    return json({ok:true,reminder:reactivated,sourceVerifiedAt:now.toISOString(),
      tradeReady:false,automaticOrders:false},200);
  }
  const {data,error}=await ctx.db.from("cloud_us_macro_reminders")
    .insert({user_id:ctx.userId,event_id:event.id,kind:event.kind,
      source,event_at:event.atUTC,status:"ARMED"}).select(columns).single();
  if(error)return json({ok:false,code:error.code==="23505"?
      "ALREADY_SCHEDULED":"SAVE_FAILED"},error.code==="23505"?409:503);
  return json({ok:true,reminder:data,sourceVerifiedAt:now.toISOString(),
    tradeReady:false,automaticOrders:false},201);
}
export async function PATCH(request:NextRequest){
  const ctx=await context();
  if(!ctx)return json({ok:false,code:"AUTH_REQUIRED"},401);
  if(!sameOrigin(request))return json({ok:false,code:"ORIGIN_FORBIDDEN"},403);
  let input:unknown;
  try{input=await request.json();}catch{return json({ok:false,code:"INVALID_JSON"},400);}
  const id=(input as {id?:unknown}|null)?.id;
  if(typeof id!=="string"||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    return json({ok:false,code:"INVALID_REMINDER_ID"},422);
  const {data,error}=await ctx.db.from("cloud_us_macro_reminders")
    .update({status:"CANCELLED"}).eq("id",id).eq("user_id",ctx.userId)
    .eq("status","ARMED").select("id").maybeSingle();
  if(error)return json({ok:false,code:"CANCEL_FAILED"},503);
  return json({ok:true,cancelled:Boolean(data)});
}
