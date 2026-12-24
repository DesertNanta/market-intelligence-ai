/**
 * Free, authoritative US macro schedule. No bearer token, no paywall assumption.
 * BLS calendar provides known ET release times. Fed meeting calendar contains
 * meeting *dates*, not a guaranteed statement clock: flag whole NY day.
 *
 * Never fabricate forecast or actual figures from a schedule.
 */
import type {UsMacroCalendar,UsMacroEvent,UsMacroKind} from "./us-macro-high-impact.ts";
import {classifyUsMacro} from "./us-macro-high-impact.ts";
import {parseOfficialBlsReferenceMonth} from "./gold-official-bls-results.ts";
import {parseBeaOfficialSchedule,parseCensusRetailSchedule} from "./us-official-supplements.ts";

const BLS_ICS="https://www.bls.gov/schedule/news_release/bls.ics";
const FED_MEETINGS="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";
const BEA="https://www.bea.gov/news/schedule/full";
const BEA_NEXT="https://www.bea.gov/news/schedule/next-year";
const CENSUS="https://www.census.gov/retail/release_schedule.html";

function easternTimeAsUtc(y:number,m:number,d:number,h:number,min:number){
  const base=Date.UTC(y,m-1,d,h,min);
  const t=new Intl.DateTimeFormat("en-US",{
    timeZone:"America/New_York",timeZoneName:"shortOffset",hour:"2-digit",
  }).formatToParts(new Date(Date.UTC(y,m-1,d,16,0)));
  const zone=t.find(part=>part.type==="timeZoneName")?.value??"";
  const match=/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(zone);
  if(!match)throw Error("Cannot resolve New York time zone");
  const minutes=(Number(match[2])*60+Number(match[3]??0))*
    (match[1]==="+"?1:-1);
  return new Date(base-minutes*60_000).toISOString();
}
const nyDay=(date:Date)=>new Intl.DateTimeFormat("en-CA",{
  timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",
}).formatToParts(date).reduce((acc,part)=>{
  if(part.type==="year")acc.y=part.value;
  if(part.type==="month")acc.m=part.value;
  if(part.type==="day")acc.d=part.value;
  return acc;
},{y:"",m:"",d:""});
export function easternCalendarDay(when:Date):string{
  const parts=nyDay(when);
  return parts.y+"-"+parts.m+"-"+parts.d;
}
function parseIcsDate(value:string,kind:string):string|null{
  const clean=value.trim();
  if(kind.includes("VALUE=DATE")||/^\d{8}$/.test(clean))return null;
  const match=/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(clean);
  if(!match)return null;
  const [yy,mm,dd,hh,mi,ss]=match.slice(1,7).map(Number);
  if(ss>59||hh>23||mi>59)return null;
  const date=new Date(Date.UTC(yy,mm-1,dd,hh,mi,ss));
  if(date.getUTCFullYear()!==yy||date.getUTCMonth()!==mm-1||date.getUTCDate()!==dd)
    return null;
  if(match[7]==="Z")return date.toISOString();
  // For the BLS schedule, reject other / omitted zones instead of assuming ET.
  if(!/TZID=(?:America\/New_York|US\/Eastern|Eastern Standard Time)/i.test(kind))
    return null;
  return easternTimeAsUtc(yy,mm,dd,hh,mi);
}
function unescapeIcs(s:string){
  return s.replace(/\\n/gi," ").replace(/\\,/g,",").replace(/\\;/g,";")
    .replace(/\\\\/g,"\\").trim();
}
export function parseBlsOfficialCalendar(ics:string,now:Date):UsMacroEvent[]{
  if(!ics.includes("BEGIN:VCALENDAR")||ics.length>1_500_000)
    throw Error("Untrusted BLS iCalendar");
  const unfolded=ics.replace(/\r\n[ \t]/g,"").replace(/\n[ \t]/g,"");
  const entries=unfolded.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g)??[];
  if(entries.length===0||entries.length>3000)throw Error("BLS calendar has no bounded events");
  const events=new Map<string,UsMacroEvent>();
  for(const event of entries){
    const fields=event.split(/\r?\n/);
    const summary=fields.find(line=>line.startsWith("SUMMARY:"))?.slice(8)??"";
    const label=unescapeIcs(summary).slice(0,110);
    const kind=classifyUsMacro(label);
    // Only these BLS-owned categories are authoritative here; Fed is separate.
    if(!kind||!["CPI","NFP","PPI","JOLTS","ECI"].includes(kind))continue;
    const start=fields.find(line=>line.startsWith("DTSTART"))??"";
    const colon=start.indexOf(":");
    if(colon<0)continue;
    const stamp=parseIcsDate(start.slice(colon+1),start.slice(0,colon));
    if(!stamp)continue;
    const t=Date.parse(stamp);
    if(t<now.valueOf()-60*86400_000||t>now.valueOf()+60*86400_000)continue;
    const id="BLS:"+kind+":"+stamp;
    events.set(id,{id,kind:kind as UsMacroKind,label,
      atUTC:stamp,actual:null,estimate:null,previous:null,period:null,
      country:"US",priority:"HIGH_CATEGORY_HEURISTIC",
    });
  }
  return [...events.values()].sort((a,b)=>a.atUTC.localeCompare(b.atUTC));
}
const monthNames=[
  "January","February","March","April","May","June","July",
  "August","September","October","November","December",
];
function readableHtml(source:string):string{
  return source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
    .replace(/<[^>]*>/g," ")
    .replace(/&nbsp;|&#160;/gi," ")
    .replace(/&ndash;|&#8211;/gi,"–")
    .replace(/&mdash;/gi,"—")
    .replace(/&amp;/gi,"&")
    .replace(/\s+/g," ").trim();
}
/**
 * BLS also publishes monthly HTML schedules. This is the no-cost fallback
 * if calendar subscription is blocked on a hosted/Windows environment.
 */
export function parseBlsOfficialMonthlyHtml(html:string,now:Date):UsMacroEvent[]{
  if(html.length>1_200_000||!html.includes("Release")||
    !html.includes("Eastern Time"))
    throw Error("Official BLS monthly schedule invalid");
  const text=readableHtml(html);
  const months=monthNames.join("|");
  const regex=new RegExp(
    "\\b(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),?\\s+"+
    "("+months+")\\s+(\\d{1,2}),\\s+(20\\d{2})\\s+"+
    "(\\d{1,2}):(\\d{2})\\s+(AM|PM)\\s+"+
    "(Consumer Price Index|Employment Situation|Producer Price Index|Job Openings and Labor Turnover Survey|Employment Cost Index)"+
    "(?:\\s+(for\\s+(?:"+months+")\\s+20\\d{2}))?\\b",
    "gi",
  );
  const matched=new Map<string,UsMacroEvent>();
  let entry:RegExpExecArray|null;
  while((entry=regex.exec(text))!==null){
    const month=monthNames.findIndex(m=>m.toLowerCase()===entry![1].toLowerCase())+1;
    const day=Number(entry[2]),year=Number(entry[3]);
    let hour=Number(entry[4])%12;
    if(entry[6].toUpperCase()==="PM")hour+=12;
    let atUTC:string;
    try{atUTC=easternTimeAsUtc(year,month,day,hour,Number(entry[5]));}
    catch{continue;}
    if(Date.parse(atUTC)<now.valueOf()-60*86400_000||
       Date.parse(atUTC)>now.valueOf()+60*86400_000)continue;
    const label=entry[7]+(entry[8]?" "+entry[8]:"");
    const kind=classifyUsMacro(label);
    if(!kind||!["CPI","NFP","PPI","JOLTS","ECI"].includes(kind))continue;
    const id="BLS:"+kind+":"+atUTC;
    matched.set(id,{
      id,kind,label,atUTC,actual:null,estimate:null,previous:null,
      period:null,country:"US",priority:"HIGH_CATEGORY_HEURISTIC",
    });
  }
  return [...matched.values()].sort((a,b)=>a.atUTC.localeCompare(b.atUTC));
}
function monthUrl(date:Date):string{
  return "https://www.bls.gov/schedule/"+date.getUTCFullYear()+"/"+
    String(date.getUTCMonth()+1).padStart(2,"0")+"_sched_list.htm";
}
async function fetchBlsHtmlFallback(now:Date,fetcher:typeof fetch){
  const current=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
  const following=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1));
  const prior=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1));
  const sources=[monthUrl(prior),monthUrl(current),monthUrl(following)];
  const responses=await Promise.allSettled(sources.map(url=>
    fetchOfficialText(url,fetcher,1_200_000)));
  const all=new Map<string,UsMacroEvent>();
  for(const response of responses){
    if(response.status!=="fulfilled")continue;
    try{
      for(const event of parseBlsOfficialMonthlyHtml(response.value,now))
        all.set(event.id,event);
    }catch{ /* One month's calendar cannot hide failure in the other. */ }
  }
  return [...all.values()].sort((a,b)=>a.atUTC.localeCompare(b.atUTC));
}

export function parseFedMeetings(html:string,now:Date):UsMacroEvent[]{
  if(html.length>2_000_000||!html.includes("FOMC")||!html.includes("Meeting"))
    throw Error("Untrusted Fed calendar");
  const rendered=readableHtml(html);
  const events:UsMacroEvent[]=[];
  for(const year of [now.getUTCFullYear()-1,now.getUTCFullYear(),now.getUTCFullYear()+1]){
    const start=rendered.indexOf(year+" FOMC Meetings");
    if(start<0)continue;
    // The Fed page lists 2026, then 2025..2021, then 2027.
    // Stop at the FIRST subsequent year header, not only year+1,
    // otherwise an old year could be mislabeled as a current meeting.
    const nextHeaders=[...rendered.matchAll(/\b20\d{2} FOMC Meetings\b/g)]
      .map(m=>m.index??0).filter(index=>index>start+16).sort((a,b)=>a-b);
    const end=nextHeaders[0]??Math.min(rendered.length,start+8000);
    const section=rendered.slice(start+18,end);
    for(let m=0;m<monthNames.length;m++){
      // Regular meeting dates are ranges (e.g., January 26-27).
      // Never parse single release dates such as "Released February 18".
      const re=new RegExp("\\b"+monthNames[m]+"\\s+(\\d{1,2})\\s*[-–]\\s*(\\d{1,2})\\b","g");
      let found:RegExpExecArray|null;
      while((found=re.exec(section))!==null){
        const day=Number(found[2]);
        const stamp=easternTimeAsUtc(year,m+1,day,12,0);
        const eventDay=easternCalendarDay(new Date(stamp));
        if(Date.parse(stamp)<now.valueOf()-60*86400_000||
          Date.parse(stamp)>now.valueOf()+60*86400_000)continue;
        events.push({
          id:"FED:FOMC:"+eventDay,kind:"FOMC",
          label:"FOMC meeting day — statement time NOT verified",
          atUTC:stamp,actual:null,estimate:null,previous:null,period:null,
          country:"US",priority:"HIGH_CATEGORY_HEURISTIC",
          allDayEastern:true,
        });
      }
    }
  }
  return events;
}
async function fetchOfficialText(url:string,fetcher:typeof fetch,cap:number){
  const response=await fetcher(url,{
    method:"GET",redirect:"error",cache:"no-store",
    headers:{"Accept":"text/calendar,text/html;q=0.9"},
    signal:AbortSignal.timeout(7500),
  });
  if(!response.ok||Number(response.headers.get("content-length")??0)>cap)
    throw Error("Official release schedule unavailable");
  const text=await response.text();
  if(text.length>cap)throw Error("Oversized official schedule");
  return text;
}
export async function fetchOfficialUsCalendar(
  now:Date=new Date(),fetcher:typeof fetch=fetch,
):Promise<UsMacroCalendar>{
  const base={
    source:"OFFICIAL_BLS_FED" as const,
    fetchedAtUTC:now.toISOString(),
    fromUTC:new Date(now.valueOf()-60*86400_000).toISOString(),
    throughUTC:new Date(now.valueOf()+60*86400_000).toISOString(),
  };
  const unavailable=(reason:string):UsMacroCalendar=>({
    ...base,status:"UNAVAILABLE",reason,events:[],
  });
  if(!Number.isFinite(now.valueOf()))
    return unavailable("Jam server tidak valid.");
  try{
    // Start both official BLS sources concurrently: a blocked iCal must
    // not cause a 20-second chain and a browser timeout before HTML fallback.
    const [icsResult,monthly,html,beaCurrent,beaNext,censusHtml]=await Promise.all([
      fetchOfficialText(BLS_ICS,fetcher,1_500_000).catch(()=>null),
      fetchBlsHtmlFallback(now,fetcher).catch(()=>[] as UsMacroEvent[]),
      fetchOfficialText(FED_MEETINGS,fetcher,2_000_000).catch(()=>null),
      fetchOfficialText(BEA,fetcher,2_000_000).catch(()=>null),
      fetchOfficialText(BEA_NEXT,fetcher,2_000_000).catch(()=>null),
      fetchOfficialText(CENSUS,fetcher,1_500_000).catch(()=>null),
    ]);
    let bls:UsMacroEvent[]=[];
    if(icsResult){
      try{bls=parseBlsOfficialCalendar(icsResult,now);}
      catch{bls=[];}
    }
    if(bls.length===0)bls=monthly;
    else {
      // iCalendar may omit the BLS reference month, whereas the official
      // monthly HTML schedule includes "for November 2026". Match by the
      // EXACT kind and UTC release timestamp; never infer a reference month
      // by subtracting one from the calendar date.
      const htmlById=new Map(monthly.map(event=>[event.id,event]));
      bls=bls.map(event=>{
        const listed=htmlById.get(event.id);
        if(!listed||listed.kind!==event.kind)return event;
        const icsMonth=parseOfficialBlsReferenceMonth(event.label);
        const htmlMonth=parseOfficialBlsReferenceMonth(listed.label);
        // Inconsistent government calendar labels must fail closed.
        if(icsMonth&&htmlMonth&&icsMonth!==htmlMonth)
          return {...event,label:event.label.replace(
            /\s+for\s+[A-Za-z]+\s+20\d{2}\b/i,"")};
        if(!icsMonth&&htmlMonth)return {...event,label:listed.label};
        return event;
      });
    }
    let fed:UsMacroEvent[]=[];
    if(html){
      try{fed=parseFedMeetings(html,now);}
      catch{fed=[];}
    }
    // Preserve independently verified schedules if only one upstream source
    // failed, but never assert full official calendar coverage from them.
    // BEA/Census-only schedules can still be displayed as PARTIAL history.
    // Missing BLS/Fed must NEVER establish a clear-to-trade news calendar.
    const primaryCoverage={
      bls:bls.length?"AVAILABLE" as const:"UNVERIFIED" as const,
      fed:fed.length?"AVAILABLE" as const:"UNVERIFIED" as const,
    };
    const isPartial=bls.length===0||fed.length===0;
    let bea:UsMacroEvent[]=[];
    let retail:UsMacroEvent[]=[];
    try{
      if(beaCurrent)bea.push(...parseBeaOfficialSchedule(beaCurrent,now,now.getUTCFullYear()));
      if(beaNext)bea.push(...parseBeaOfficialSchedule(beaNext,now,now.getUTCFullYear()+1));
    }catch{bea=[];}
    try{if(censusHtml)retail=parseCensusRetailSchedule(censusHtml,now);}catch{retail=[];}
    if(bls.length===0&&fed.length===0&&bea.length===0&&retail.length===0)
      return unavailable("Tidak ada jadwal resmi BLS, Fed, BEA atau Census yang berhasil diverifikasi.");
    const supplementaryCoverage={
      bea:bea.length?"AVAILABLE" as const:"UNVERIFIED" as const,
      census:retail.length?"AVAILABLE" as const:"UNVERIFIED" as const,
    };
    const events=[...bls,...fed,...bea,...retail].sort((a,b)=>a.atUTC.localeCompare(b.atUTC)).slice(-120);
    return {...base,status:isPartial?"PARTIAL":"AVAILABLE",
      reason:isPartial?"Kalender BLS atau FOMC hanya sebagian: periksa sumber yang belum tersedia.":null,
      events,primaryCoverage,supplementaryCoverage};
  }catch{
    return unavailable("Sumber kalender BLS/Fed tidak dapat divalidasi; cek jadwal resmi.");
  }
}
