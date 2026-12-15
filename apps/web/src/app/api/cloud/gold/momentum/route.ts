import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});

/** Shared Gold API reference momentum. Authenticated read only, never broker quotes. */
export async function GET(){
  try{
    const db=await createClient();
    const {data:user,error:authError}=await db.auth.getUser();
    if(authError||!user.user)return json({ok:false,code:"AUTH_REQUIRED"},401);
    const {data,error}=await db.from("cloud_gold_momentum_state")
      .select("state,provider,source_observed_at,last_price,change_pct,sma5,sma20,sample_count,explanation,evaluated_at")
      .eq("id",1).maybeSingle();
    if(error||!data)return json({ok:false,code:"RESEARCH_NOT_READY",
      status:"WAIT",tradeReady:false,automaticOrders:false},503);
    const now=Date.now(),sourceTime=Date.parse(data.source_observed_at??"");
    const evaluated=Date.parse(data.evaluated_at??"");
    const fresh=Number.isFinite(sourceTime)&&Number.isFinite(evaluated)&&
      now-sourceTime>=-30_000&&now-sourceTime<=3*60_000&&
      now-evaluated>=-30_000&&now-evaluated<=3*60_000;
    return json({ok:true,
      status:fresh?data.state:"WAIT",
      source: "GOLD_API_SPOT_SAMPLES",data:{
        ...data,state:fresh?data.state:"WAIT",
        explanation:fresh?data.explanation:"Data spot/analisis belum segar; tidak ada kandidat WATCH yang dapat dipakai.",
      },
      sourceFresh:fresh,broker:"NOT_HFM_XAUUSDc",
      entry:null,stopLoss:null,takeProfit:null,
      tradeReady:false,automaticOrders:false});
  }catch{
    return json({ok:false,code:"RESEARCH_UNAVAILABLE",
      status:"WAIT",tradeReady:false,automaticOrders:false},503);
  }
}
