import {NextResponse,type NextRequest} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {fetchOfficialUsCalendar} from "@/lib/us-official-macro";
import {getOfficialBlsPublishedData,parseOfficialBlsReferenceMonth}
  from "@/lib/gold-official-bls-results";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=40;
const headers={"Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff"} as const;
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers});
/** Owner-requested official BLS monthly observations, NOT news consensus.
 * It only queries the keyless v1 API for a source-verified, past event.
 */
export async function GET(request:NextRequest){
  try{
    const db=await createClient();
    const {data,error}=await db.auth.getUser();
    if(error||!data.user)return json({ok:false,code:"AUTH_REQUIRED",
      tradeReady:false,automaticOrders:false},401);
  }catch{
    return json({ok:false,code:"AUTH_REQUIRED",
      tradeReady:false,automaticOrders:false},401);
  }
  const eventId=request.nextUrl.searchParams.get("eventId");
  if(!eventId||eventId.length>180||
    !/^BLS:(CPI|NFP|PPI):20\d{2}-\d{2}-\d{2}T/.test(eventId))
    return json({ok:false,code:"INVALID_EVENT_ID"},422);
  const now=new Date();
  let official;
  try{official=await fetchOfficialUsCalendar(now);}
  catch{return json({ok:false,code:"OFFICIAL_CALENDAR_UNAVAILABLE"},503);}
  if(!["AVAILABLE","PARTIAL"].includes(official.status))
    return json({ok:false,code:"OFFICIAL_CALENDAR_UNAVAILABLE"},503);
  const event=official.events.find(e=>e.id===eventId);
  const at=Date.parse(event?.atUTC??"");
  const age=now.getTime()-at;
  const reference=event?parseOfficialBlsReferenceMonth(event.label):null;
  if(!event||!event.id.startsWith("BLS:")||
    !["CPI","NFP","PPI"].includes(event.kind)||event.allDayEastern||
    !Number.isFinite(at)||age<45*60_000||age>45*86400_000||!reference)
    return json({ok:false,code:"RELEASE_NOT_CONFIRMED",
      message:"Acara harus sudah dirilis dan mencantumkan bulan referensi secara resmi."},422);

  try{
    const hot=age<4*3600_000;
    const observations=await getOfficialBlsPublishedData(reference,now,fetch,hot);
    const accepted=observations.items.filter(v=>
      event.kind==="CPI"?["HEADLINE_CPI_MOM","CORE_CPI_MOM"].includes(v.metric):
      event.kind==="PPI"?v.metric==="HEADLINE_PPI_MOM":
      ["NONFARM_PAYROLL_CHANGE_K","UNEMPLOYMENT_RATE"].includes(v.metric));
    if(!accepted.length)
      return json({ok:true,status:"PENDING",kind:event.kind,
        period:reference,observations:[],
        explanation:"Seri BLS untuk periode rilis ini belum tersedia. Jangan mengarang actual atau mengganti dengan data bulan lain.",
        tradeReady:false,automaticOrders:false});
    return json({ok:true,status:accepted.length===(event.kind==="PPI"?1:2)?"AVAILABLE":"PARTIAL",
      kind:event.kind,period:reference,
      observations:accepted,
      retrievedAtUTC:observations.retrievedAtUTC,
      explanation:observations.disclaimer,
      source:"BLS_PUBLIC_API_V1_PUBLISHED_SERIES",
      sourceUrl:"https://www.bls.gov/developers/",
      actualFirstReleaseVerified:false,
      forecastVerified:false,tradeReady:false,automaticOrders:false});
  }catch{
    return json({ok:false,code:"BLS_SERIES_UNAVAILABLE",
      message:"BLS API publik tidak dapat diakses atau kuotanya terbatas; data tidak diisi secara spekulatif.",
      tradeReady:false,automaticOrders:false},503);
  }
}
