import {NextResponse,type NextRequest} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {assessGoldWatch,type Sample} from "@/lib/cloud-gold-watch-diagnostics";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
type Context={userId:string;db:Awaited<ReturnType<typeof createClient>>};
async function authorize():Promise<Context|null>{
  try{
    const db=await createClient();
    const {data,error}=await db.auth.getUser();
    if(error||!data.user)return null;
    return {db,userId:data.user.id};
  }catch{return null;}
}
function sameOrigin(request:NextRequest){
  const origin=request.headers.get("origin");
  if(!origin)return false;
  try{
    const url=new URL(origin),own=new URL(request.url);
    return url.protocol==="https:"&&url.host===own.host||
      url.protocol==="http:"&&own.hostname==="localhost"&&url.host===own.host;
  }catch{return false;}
}
const projection="id,direction,target_price,status,created_at,triggered_at,triggered_price";
export async function GET(){
  const ctx=await authorize();
  if(!ctx)return json({ok:false,code:"AUTH_REQUIRED"},401);
  const {data,error}=await ctx.db.from("cloud_gold_price_watches")
    .select(projection).eq("user_id",ctx.userId)
    .in("status",["ACTIVE","TRIGGERED"])
    .order("created_at",{ascending:false}).limit(25);
  if(error)return json({ok:false,code:"WATCHES_UNAVAILABLE"},503);
  // Shared independent spot samples, readable through authenticated RLS.
  // Broker HFM quotes, user positions and secret settings are never returned.
  const {data:samples,error:sampleError}=await ctx.db.from("cloud_gold_spot_quotes")
    .select("price_usd_oz,observed_at").order("observed_at",{ascending:false}).limit(2);
  const newest=!sampleError&&samples?.[0]?samples[0] as Sample:null;
  const previous=!sampleError&&samples?.[1]?samples[1] as Sample:null;
  const checkedAt=new Date();
  const diagnostics=(data??[]).map(w=>({
    id:w.id,...assessGoldWatch(w,newest,previous,checkedAt),
  }));
  return json({ok:true,watches:data??[],diagnostics,
    spotMonitor:{source:"Gold API independent XAU/USD",sampledAt:newest?.observed_at??null,
      lastSamplePrice:newest?.price_usd_oz??null,checkedAt:checkedAt.toISOString(),
      sampleAvailable:!sampleError&&!!newest},
    brokerSignals:false,automaticOrders:false});
}
export async function POST(request:NextRequest){
  const ctx=await authorize();
  if(!ctx)return json({ok:false,code:"AUTH_REQUIRED"},401);
  if(!sameOrigin(request))return json({ok:false,code:"ORIGIN_FORBIDDEN"},403);
  let input:unknown;
  try{input=await request.json();}catch{return json({ok:false,code:"INVALID_JSON"},400);}
  if(!input||typeof input!=="object"||Array.isArray(input))
    return json({ok:false,code:"INVALID_WATCH"},400);
  const body=input as Record<string,unknown>;
  const direction=body.direction,price=body.targetPrice;
  if((direction!=="ABOVE"&&direction!=="BELOW")||
     typeof price!=="number"||!Number.isFinite(price)||
     price<100||price>100000||Math.round(price*100)/100!==price)
    return json({ok:false,code:"INVALID_PRICE_OR_DIRECTION"},400);
  const {count,error:ce}=await ctx.db.from("cloud_gold_price_watches")
    .select("id",{count:"exact",head:true}).eq("user_id",ctx.userId)
    .eq("status","ACTIVE");
  if(ce)return json({ok:false,code:"WATCHES_UNAVAILABLE"},503);
  if((count??0)>=10)return json({ok:false,code:"LIMIT_10_ACTIVE"},429);
  const {data,error}=await ctx.db.from("cloud_gold_price_watches")
    .insert({user_id:ctx.userId,direction,target_price:price,status:"ACTIVE"})
    .select(projection).single();
  if(error)return json({ok:false,code:"CREATE_FAILED"},503);
  return json({ok:true,watch:data,tradeReady:false,automaticOrders:false},201);
}
export async function PATCH(request:NextRequest){
  const ctx=await authorize();
  if(!ctx)return json({ok:false,code:"AUTH_REQUIRED"},401);
  if(!sameOrigin(request))return json({ok:false,code:"ORIGIN_FORBIDDEN"},403);
  let input:unknown;
  try{input=await request.json();}catch{return json({ok:false,code:"INVALID_JSON"},400);}
  const id=(input as {id?:unknown}|null)?.id;
  if(typeof id!=="string"||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))
    return json({ok:false,code:"INVALID_WATCH_ID"},400);
  const {data,error}=await ctx.db.from("cloud_gold_price_watches")
    .update({status:"CANCELLED"}).eq("id",id)
    .eq("user_id",ctx.userId).eq("status","ACTIVE")
    .select("id").maybeSingle();
  if(error)return json({ok:false,code:"CANCEL_FAILED"},503);
  return json({ok:true,cancelled:Boolean(data)});
}
