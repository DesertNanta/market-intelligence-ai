import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {createClient} from "@/lib/supabase/server";
import {fetchUsMacroCalendar} from "@/lib/us-macro-provider";
import {assessUsNewsGuard,type UsMacroCalendar} from "@/lib/us-macro-high-impact";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});
type Cached={until:number;tokenHash:string;data:UsMacroCalendar};
let cached:Cached|null=null;
let inFlight:Promise<UsMacroCalendar>|null=null;

/** Cached single-provider request per Node process. Not a tick-by-tick feed. */
export async function GET(){
  try{
    const supabase=await createClient();
    const {data,error}=await supabase.auth.getUser();
    if(error||!data.user)return json({ok:false,code:"AUTH_REQUIRED",message:"Login diperlukan."},401);
  }catch{return json({ok:false,code:"AUTH_REQUIRED",message:"Login diperlukan."},401);}

  const now=new Date();
  const key=createHash("sha256").update(process.env.EODHD_API_TOKEN??"").digest("hex");
  if(!cached||cached.until<=now.valueOf()||cached.tokenHash!==key){
    try{
      if(!inFlight)inFlight=fetchUsMacroCalendar(process.env.EODHD_API_TOKEN,now)
        .finally(()=>{inFlight=null;});
      const value=await inFlight;
      cached={tokenHash:key,data:value,
        // Bounded repeated provider requests; API response is NEVER live.
        until:now.valueOf()+(value.status==="AVAILABLE"?10:20)*60_000};
    }catch{
      cached={tokenHash:key,until:now.valueOf()+10*60_000,
        data:{source:"EODHD_ECONOMIC_EVENTS",status:"UNAVAILABLE",
          fetchedAtUTC:now.toISOString(),fromUTC:now.toISOString(),
          throughUTC:now.toISOString(),events:[],
          reason:"Economic Events tidak dapat diperiksa."}};
    }
  }
  const data=cached.data;
  const guard=assessUsNewsGuard(data,new Date());
  return json({ok:true,version:"US_MACRO_GUARD_V1",calendar:data,guard,
    method:"CATEGORY_HEURISTIC_NOT_PROVIDER_IMPACT_SCORE",
    liveReleaseFeed:false,tradeReady:false,
    officialLinks:{
      bls:"https://www.bls.gov/schedule/",
      fomc:"https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
    }});
}
