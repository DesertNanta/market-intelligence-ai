import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {parseGoldApiSpot,parseStoredCloudSpot,deriveCloudSpotTrend,
  type CloudSpotQuote} from "@/lib/cloud-gold-spot";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers});
export async function GET(){
  let supabase:Awaited<ReturnType<typeof createClient>>;
  try{
    supabase=await createClient();
    const {data,error}=await supabase.auth.getUser();
    if(error||!data.user)return json({ok:false,code:"AUTH_REQUIRED"},401);
  }catch{return json({ok:false,code:"AUTH_REQUIRED"},401);}
  const now=new Date();
  // A shared market-data table. No user-specific positions/trades are queried.
  let stored:CloudSpotQuote|null=null,trend=deriveCloudSpotTrend([],now);
  try{
    const {data,error}=await supabase.from("cloud_gold_spot_quotes")
      .select("provider,symbol,price_usd_oz,observed_at,received_at")
      .order("observed_at",{ascending:false}).limit(90);
    if(!error&&Array.isArray(data)){
      stored=parseStoredCloudSpot(data[0],now);
      trend=deriveCloudSpotTrend(data,now);
    }
  }catch{/* Table may not yet be deployed: remote price still works. */}
  let direct:CloudSpotQuote|null=null;
  try{
    const response=await fetch("https://api.gold-api.com/price/XAU",{
      method:"GET",headers:{Accept:"application/json"},
      next:{revalidate:45},signal:AbortSignal.timeout(7500),
    });
    if(response.ok){
      const payload=await response.json() as unknown;
      direct=parseGoldApiSpot(payload,now);
    }
  }catch{/* Upstream outage => serve stale reference with clear WAIT status. */}
  const price=[direct,stored].filter((p):p is CloudSpotQuote=>p!==null)
    .sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt))[0]??null;
  const live=price?.freshness==="FRESH";
  return json({
    ok:true,version:"CLOUD_GOLD_REFERENCE_V1",
    state:live?"SPOT_REFERENCE_FRESH":price?"SPOT_REFERENCE_STALE":"NO_SOURCE",
    price:price??null,trend,
    source:"Gold API independent XAU/USD spot, not HFM XAUUSDc",
    snapshotHistoryKind:"approximately 1-minute independent spot samples, not M1 candles",
    phoneAvailable:true,hfmLiveAvailable:false,
    executableSignal:"WAIT",entry:null,stopLoss:null,takeProfit:null,
    tradeReady:false,automaticOrders:false,
    note:live
      ?"Referensi spot tersedia. Cek Bid/Ask XAUUSDc, spread dan candle MT5 sebelum entry manual."
      :"Sumber spot belum segar/tersedia. Jangan gunakan angka lama untuk entry.",
    fetchedAt:now.toISOString(),
  });
}
