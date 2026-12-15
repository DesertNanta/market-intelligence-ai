import {NextResponse,type NextRequest} from "next/server";
import {createClient} from "@/lib/supabase/server";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});

async function authorize(){
  try{
    const db=await createClient();
    const {data,error}=await db.auth.getUser();
    if(error||!data.user)return null;
    return {db,userId:data.user.id};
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
const projection="telegram_chat_id,enabled,momentum_enabled,updated_at";
export async function GET(){
  const context=await authorize();
  if(!context)return json({ok:false,code:"AUTH_REQUIRED"},401);
  const {data,error}=await context.db.from("cloud_telegram_alert_prefs")
    .select(projection).eq("user_id",context.userId).maybeSingle();
  if(error)return json({ok:false,code:"PREFS_UNAVAILABLE"},503);
  return json({ok:true,
    subscription:data?{chatId:String(data.telegram_chat_id),
      enabled:data.enabled,momentumEnabled:Boolean(data.momentum_enabled),updatedAt:data.updated_at}:null,
    deliveryState:"NOT_VERIFIED", // Never claim a Telegram message was delivered.
    watchesAreSpotOnly:true,tradeReady:false,automaticOrders:false});
}
export async function POST(request:NextRequest){
  const context=await authorize();
  if(!context)return json({ok:false,code:"AUTH_REQUIRED"},401);
  if(!sameOrigin(request))return json({ok:false,code:"ORIGIN_FORBIDDEN"},403);
  if(Number(request.headers.get("content-length")??"0")>250)
    return json({ok:false,code:"PAYLOAD_TOO_LARGE"},413);
  let raw:unknown;
  try{raw=await request.json();}catch{return json({ok:false,code:"INVALID_JSON"},400);}
  if(!raw||typeof raw!=="object"||Array.isArray(raw))
    return json({ok:false,code:"INVALID_INPUT"},422);
  const body=raw as Record<string,unknown>;
  if(Object.keys(body).some(x=>!["chatId","enabled","momentumEnabled"].includes(x))||
     typeof body.chatId!=="string"||
     !/^[1-9][0-9]{0,14}$/.test(body.chatId)||
     typeof body.enabled!=="boolean"||
     (body.momentumEnabled!==undefined&&typeof body.momentumEnabled!=="boolean"))
    return json({ok:false,code:"INVALID_CHAT_ID_OR_ENABLED"},422);
  // Column-limited RLS grants intentionally prohibit updating user_id.
  // Avoid upsert's potential UPDATE of user_id: insert or update explicitly.
  const {data:existing,error:readError}=await context.db
    .from("cloud_telegram_alert_prefs").select("user_id")
    .eq("user_id",context.userId).maybeSingle();
  if(readError)return json({ok:false,code:"PREFS_UNAVAILABLE"},503);
  const values={telegram_chat_id:body.chatId,enabled:body.enabled,
    ...(body.momentumEnabled===undefined?{}:{momentum_enabled:body.momentumEnabled})};
  const operation=existing
    ?context.db.from("cloud_telegram_alert_prefs").update(values)
      .eq("user_id",context.userId)
    :context.db.from("cloud_telegram_alert_prefs").insert({
      ...values,user_id:context.userId,
    });
  const {data,error}=await operation.select(projection).single();
  if(error)return json({ok:false,code:"SAVE_FAILED"},503);
  return json({ok:true,subscription:{chatId:String(data.telegram_chat_id),
      enabled:data.enabled,momentumEnabled:Boolean(data.momentum_enabled),updatedAt:data.updated_at},
    deliveryState:"NOT_VERIFIED",watchesAreSpotOnly:true,
    tradeReady:false,automaticOrders:false});
}
