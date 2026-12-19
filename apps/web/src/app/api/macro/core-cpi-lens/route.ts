import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {getCoreCpiNewsLens} from "@/lib/gold-core-cpi-provider";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
export async function GET(){
  try{
    const db=await createClient();
    const {data,error}=await db.auth.getUser();
    if(error||!data.user)
      return NextResponse.json({ok:false,code:"AUTH_REQUIRED"},
        {status:401,headers});
  }catch{
    return NextResponse.json({ok:false,code:"AUTH_REQUIRED"},
      {status:401,headers});
  }
  const data=await getCoreCpiNewsLens().catch(()=>null);
  if(!data)return NextResponse.json({
    ok:false,code:"SOURCE_UNAVAILABLE",tradeReady:false,
  },{status:503,headers});
  return NextResponse.json({ok:true,data,tradeReady:false,
    automaticOrders:false,providerName:"EODHD optional + official BLS schedule"},
    {headers});
}
