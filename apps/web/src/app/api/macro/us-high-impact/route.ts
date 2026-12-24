import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {fetchOfficialUsCalendar} from "@/lib/us-official-macro";
import {assessUsNewsGuard,type UsMacroCalendar} from "@/lib/us-macro-high-impact";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});
type Cached={until:number;data:UsMacroCalendar};
let cached:Cached|null=null;
let inFlight:Promise<UsMacroCalendar>|null=null;

/** Free official BLS/Fed schedule, no paid EODHD macro API request. */
export async function GET(){
  try{
    const supabase=await createClient();
    const {data,error}=await supabase.auth.getUser();
    if(error||!data.user)
      return json({ok:false,code:"AUTH_REQUIRED",message:"Login diperlukan."},401);
  }catch{
    return json({ok:false,code:"AUTH_REQUIRED",message:"Login diperlukan."},401);
  }
  const now=new Date();
  if(!cached||cached.until<=now.valueOf()){
    try{
      if(!inFlight){
        inFlight=fetchOfficialUsCalendar(now).finally(()=>{inFlight=null;});
      }
      const value=await inFlight;
      cached={data:value,
        // Source freshness guard is 35m, so never cache success >20m.
        until:now.valueOf()+(value.status==="AVAILABLE"?20:10)*60_000};
    }catch{
      cached={until:now.valueOf()+10*60_000,
        data:{source:"OFFICIAL_BLS_FED",status:"UNAVAILABLE",
          fetchedAtUTC:now.toISOString(),
          fromUTC:now.toISOString(),throughUTC:now.toISOString(),
          events:[],reason:"Kalender resmi tidak dapat diperiksa."}};
    }
  }
  const data=cached.data;
  const guard=assessUsNewsGuard(data,new Date());
  return json({ok:true,version:"US_MACRO_GUARD_V1",calendar:data,guard,
    method:"OFFICIAL_US_SCHEDULE_CATEGORY_HEURISTIC",
    officialSources:["BLS_ICAL","FED_MEETING_CALENDAR","BEA_SCHEDULE","CENSUS_RETAIL"],
    liveReleaseFeed:false,tradeReady:false,
    actualForecastProvided:false,
    officialLinks:{
      bls:"https://www.bls.gov/schedule/news_release/bls.ics",
      fomc:"https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
      bea:"https://www.bea.gov/news/schedule/full",
      retail:"https://www.census.gov/retail/release_schedule.html",
    }});
}
