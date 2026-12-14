import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {fetchGoldOfficialEvidence} from "@/lib/gold-official-fundamental-provider";
import type {GoldFundamentalEvidence} from "@/lib/gold-fundamental-evidence";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff"} as const;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
let cached:{until:number;data:GoldFundamentalEvidence}|null=null;
let inFlight:Promise<GoldFundamentalEvidence>|null=null;
export async function GET(){
  try{
    const supabase=await createClient();
    const {data,error}=await supabase.auth.getUser();
    if(error||!data.user)return json({ok:false,code:"AUTH_REQUIRED"},401);
  }catch{return json({ok:false,code:"AUTH_REQUIRED"},401);}
  const now=Date.now();
  if(!cached||cached.until<=now){
    if(!inFlight)inFlight=fetchGoldOfficialEvidence(new Date()).finally(()=>{inFlight=null;});
    try{
      const value=await inFlight;
      cached={data:value,until:now+(
        value.nominal&&value.eurusd?10:2)*60_000};
    }catch{
      cached=null;
      return json({ok:false,code:"OFFICIAL_SOURCES_UNAVAILABLE",
        message:"Bukti fundamental resmi belum bisa diambil."},503);
    }
  }
  return json({ok:true,version:"GOLD_OFFICIAL_MACRO_EVIDENCE_V1",
    data:cached.data,forecastActualVerified:false,tradeReady:false,
    automaticOrders:false});
}
