/**
 * Read-only official US event calendar. Sources are fixed to BLS iCalendar
 * and the Federal Reserve FOMC meeting calendar. No RSS aggregator, no
 * forecasted data surprises or broker quote masquerading as official.
 */
export type OfficialMacroKind = "CPI" | "NFP" | "PPI" | "FOMC_MEETING";
export type OfficialMacroEvent = {
  id: string;
  kind: OfficialMacroKind;
  title: string;
  source: "BLS" | "FED";
  sourceUrl: string;
  easternDate: string;
  startsAtIso: string | null;
  precision: "TIMED" | "DATE_ONLY";
};
export type OfficialMacroCalendar = {
  version: "OFFICIAL_US_MACRO_CALENDAR_V1";
  checkedAt: string;
  status: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
  sourceStatus: { BLS: "AVAILABLE" | "UNAVAILABLE"; FED: "AVAILABLE" | "UNAVAILABLE" };
  risk: "BLACKOUT" | "UNKNOWN" | "MONITOR";
  blackoutEvents: OfficialMacroEvent[];
  upcomingEvents: OfficialMacroEvent[];
  inspectedEventCount: number;
  notes: string[];
};
const BLS_URL = "https://www.bls.gov/schedule/news_release/bls.ics";
const FED_URL = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";
const minute = 60_000;
const day = 86_400_000;
const nyZone = "America/New_York";

function easternParts(utc: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: nyZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(utc);
  const take = (key: string) => Number(parts.find(part => part.type === key)?.value);
  return { year: take("year"), month: take("month"), day: take("day"),
    hour: take("hour"), minute: take("minute") };
}

function dateKey(y: number, m: number, d: number): string | null {
  const epoch = Date.UTC(y,m-1,d);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)
    || y < 2020 || y > 2100 || !Number.isFinite(epoch)
    || new Date(epoch).toISOString().slice(0,10) !==
      String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0")) {
    return null;
  }
  return new Date(epoch).toISOString().slice(0,10);
}

/** DST-aware conversion with a roundtrip check: no guessed WITA or UTC offset. */
function easternLocalToIso(y:number,m:number,d:number,h:number,min:number):string|null {
  if (!dateKey(y,m,d) || h < 0 || h > 23 || min < 0 || min > 59) return null;
  const base=Date.UTC(y,m-1,d,h,min);
  const probe=new Date(base);
  const formatted = new Intl.DateTimeFormat("en-US",{
    timeZone:nyZone,timeZoneName:"shortOffset"
  }).formatToParts(probe).find(x=>x.type==="timeZoneName")?.value??"";
  const match=/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(formatted);
  if(!match)return null;
  const offset=(match[1]==="-"?-1:1)*
    (Number(match[2])*60+Number(match[3]??"0"))*minute;
  const utc=new Date(base-offset);
  const check=easternParts(utc);
  return check.year===y&&check.month===m&&check.day===d
    &&check.hour===h&&check.minute===min?utc.toISOString():null;
}
export function easternDateOf(now:Date):string {
  if(!Number.isFinite(now.getTime()))throw Error("Waktu pemeriksaan tidak valid.");
  const p=easternParts(now);
  return dateKey(p.year,p.month,p.day)!;
}

function parseIcsStart(property:string):{
  easternDate:string;startsAtIso:string|null;precision:"TIMED"|"DATE_ONLY"
}|null {
  const colon=property.indexOf(":");
  if (colon<0)return null;
  const head=property.slice(0,colon).toUpperCase();
  const raw=property.slice(colon+1).trim();
  const match=/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(raw);
  if(!match)return null;
  const [,ys,ms,ds,hs,mns,ss,z]=match;
  const y=Number(ys),m=Number(ms),d=Number(ds);
  const easternDate=dateKey(y,m,d);
  if(!easternDate)return null;
  if(!hs||head.includes("VALUE=DATE")) {
    return {easternDate,startsAtIso:null,precision:"DATE_ONLY"};
  }
  if(ss&&Number(ss)>59)return null;
  const h=Number(hs),min=Number(mns);
  let iso:string|null=null;
  if(z==="Z") {
    const epoch=Date.UTC(y,m-1,d,h,min,Number(ss??"0"));
    const parsed=new Date(epoch);
    if(!Number.isFinite(epoch)||parsed.getUTCFullYear()!==y||
      parsed.getUTCMonth()!==m-1||parsed.getUTCDate()!==d||h>23||min>59) return null;
    iso=parsed.toISOString();
    const et=easternParts(parsed);
    const date=dateKey(et.year,et.month,et.day);
    if(!date)return null;
    return {easternDate:date,startsAtIso:iso,precision:"TIMED"};
  }
  // BLS calendar is stated to use US Eastern. Only accept known TZIDs
  // or the source's documented floating Eastern wall-clock time.
  if(head.includes("TZID=")&&
    !/(?:TZID=)(?:AMERICA\/NEW_YORK|US\/EASTERN|EASTERN STANDARD TIME)(?:;|$)/.test(head))
    return null;
  iso=easternLocalToIso(y,m,d,h,min);
  return iso?{easternDate,startsAtIso:iso,precision:"TIMED"}:null;
}
function kindOf(summary:string):OfficialMacroKind|null {
  if(/consumer price index/i.test(summary))return "CPI";
  if(/employment situation/i.test(summary))return "NFP";
  if(/producer price index/i.test(summary))return "PPI";
  return null;
}
export function parseBlsIcal(ics:string):OfficialMacroEvent[] {
  if(!ics.startsWith("BEGIN:VCALENDAR")||ics.length>2_000_000)throw Error("Format iCalendar resmi tidak valid.");
  const unfolded=ics.replace(/\r\n/g,"\n").replace(/\n[ \t]/g,"");
  const blocks=unfolded.split("BEGIN:VEVENT").slice(1,1000);
  if(blocks.length===0)throw Error("Kalender BLS tidak berisi acara.");
  const events:OfficialMacroEvent[]=[];
  const seen=new Set<string>();
  for(const block of blocks){
    const segment=block.split("END:VEVENT",1)[0];
    const lines=segment.split("\n").map(s=>s.trim());
    const titleLine=lines.find(s=>s.startsWith("SUMMARY:"));
    const dateLine=lines.find(s=>s.startsWith("DTSTART"));
    const summary=titleLine?.slice("SUMMARY:".length)
      .replace(/\\[,;]/g,",").replace(/\\n/gi," ").trim()??"";
    const kind=kindOf(summary);
    const timing=dateLine?parseIcsStart(dateLine):null;
    if(!kind||!timing)continue;
    const uidLine=lines.find(s=>s.startsWith("UID:"))?.slice(4).trim();
    const id="BLS-"+(uidLine?.replace(/[^a-zA-Z0-9._@-]/g,"").slice(0,72)||
      kind+"-"+timing.easternDate+"-"+(timing.startsAtIso??"DAY"));
    if(seen.has(id))continue;
    seen.add(id);
    events.push({
      id,kind,title:summary.slice(0,130),source:"BLS",sourceUrl:BLS_URL,
      easternDate:timing.easternDate,startsAtIso:timing.startsAtIso,
      precision:timing.precision,
    });
  }
  if(events.length===0)throw Error("Tidak ada rilis CPI/NFP/PPI yang dapat dikenali.");
  return events.sort((a,b)=>(a.startsAtIso??a.easternDate).localeCompare(b.startsAtIso??b.easternDate));
}
const months:Record<string,number>={
  January:1,February:2,March:3,April:4,May:5,June:6,
  July:7,August:8,September:9,October:10,November:11,December:12,
};
/** FOMC website publishes meeting DAYS; do not invent exact policy statement hour. */
export function parseFomcMeetingDays(html:string,years:number[]):OfficialMacroEvent[]{
  if(html.length>1_500_000||!/<html\b/i.test(html))throw Error("Format kalender Fed tidak sesuai.");
  const text=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
    .replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/gi," ")
    .replace(/\s+/g," ");
  const events:OfficialMacroEvent[]=[];
  for(const year of years) {
    const marker=year+" FOMC Meetings";
    const start=text.indexOf(marker);
    if(start<0)continue;
    const remaining=text.slice(start+marker.length);
    const nextHeading=/\b20\d{2} FOMC Meetings\b/.exec(remaining);
    const section=remaining.slice(0,nextHeading?.index??remaining.length);
    const regex=/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})\s*[-–]\s*(\d{1,2})\*?/g;
    for(const hit of section.matchAll(regex)) {
      const m=months[hit[1]];
      const first=Number(hit[2]),last=Number(hit[3]);
      if(last<first||last-first>3)continue; // No guessed cross-month meeting.
      for(let date=first;date<=last;date++){
        const easternDate=dateKey(year,m,date);
        if(!easternDate)continue;
        events.push({
          id:"FED-FOMC-"+easternDate,kind:"FOMC_MEETING",
          title:"FOMC meeting date (exact statement time not published here)",
          source:"FED",sourceUrl:FED_URL,easternDate,
          startsAtIso:null,precision:"DATE_ONLY",
        });
      }
    }
  }
  if(events.length<2)throw Error("Tanggal rapat FOMC tidak terbaca.");
  return events.sort((a,b)=>a.easternDate.localeCompare(b.easternDate));
}
function classifyRisk(events:OfficialMacroEvent[],now:Date):OfficialMacroEvent[] {
  const easternToday=easternDateOf(now);
  return events.filter(event=>{
    if(event.precision==="DATE_ONLY"||!event.startsAtIso) {
      // Exact time unavailable: conservative blackout for whole Eastern date.
      return event.easternDate===easternToday;
    }
    const epoch=Date.parse(event.startsAtIso);
    const delta=epoch-now.valueOf();
    return Number.isFinite(epoch)&&delta>=-30*minute&&delta<=90*minute;
  });
}

export function composeOfficialMacroCalendar(
  bls:OfficialMacroEvent[]|null,
  fed:OfficialMacroEvent[]|null,
  now:Date=new Date(),
):OfficialMacroCalendar{
  const status:OfficialMacroCalendar["status"]=bls&&fed?"AVAILABLE"
    :bls||fed?"PARTIAL":"UNAVAILABLE";
  const all=[...(bls??[]),...(fed??[])].sort((a,b)=>
    (a.startsAtIso??a.easternDate).localeCompare(b.startsAtIso??b.easternDate));
  const blackoutEvents=classifyRisk(all,now);
  const horizon=now.valueOf()+30*day;
  const future=all.filter(event=>{
    if(event.precision==="DATE_ONLY"){
      return event.easternDate>=easternDateOf(now)
        && event.easternDate<=easternDateOf(new Date(horizon));
    }
    const t=Date.parse(event.startsAtIso!);
    return t>=now.valueOf()-30*minute&&t<=horizon;
  }).slice(0,15);
  return {
    version:"OFFICIAL_US_MACRO_CALENDAR_V1",
    checkedAt:now.toISOString(),status,
    sourceStatus:{BLS:bls?"AVAILABLE":"UNAVAILABLE",FED:fed?"AVAILABLE":"UNAVAILABLE"},
    risk:blackoutEvents.length?"BLACKOUT":status==="AVAILABLE"?"MONITOR":"UNKNOWN",
    blackoutEvents,upcomingEvents:future,inspectedEventCount:all.length,
    notes:[
      "BLS: CPI, Employment Situation (NFP), PPI memakai kalender resmi iCal. Jadwal dapat diubah penerbit.",
      "Federal Reserve: hari rapat FOMC diperoleh dari jadwal rapat resmi; jam keputusan tidak diasumsikan, seluruh tanggal rapat diperlakukan blackout.",
      "Rilis BLS bertimestamp: 90 menit sebelum sampai 30 menit sesudah rilis = blackout konservatif aplikasi, bukan aturan BLS/Fed.",
      "Jika salah satu sumber gagal diambil atau diparsing, status UNKNOWN dan pemeriksaan eksekusi tetap diblokir.",
      "Sumber kalender resmi bukan feed dampak berita/surprise aktual, bukan rekomendasi BUY/SELL atau jaminan harga broker.",
    ],
  };
}

type Fetcher=typeof fetch;
async function officialText(url:string,fetcher:Fetcher):Promise<string> {
  const result=await fetcher(url,{
    method:"GET",redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{Accept:"text/calendar,text/html,text/plain"},
    next:{revalidate:3600},
  });
  if(!result.ok)throw Error("Sumber resmi gagal merespons.");
  const length=Number(result.headers.get("content-length")??"0");
  if(Number.isFinite(length)&&length>1_500_000)throw Error("Respons kalender terlalu besar.");
  const body=await result.text();
  if(body.length>1_500_000)throw Error("Kalender terlalu besar.");
  return body;
}

export async function loadOfficialMacroCalendar(
  now:Date=new Date(),fetcher:Fetcher=fetch,
):Promise<OfficialMacroCalendar>{
  const y=easternParts(now).year;
  const [bls,fed]=await Promise.allSettled([
    officialText(BLS_URL,fetcher).then(parseBlsIcal),
    officialText(FED_URL,fetcher).then(html=>parseFomcMeetingDays(html,[y,y+1])),
  ]);
  const b=bls.status==="fulfilled"?bls.value:null;
  const f=fed.status==="fulfilled"?fed.value:null;
  // Feed with no remaining relevant event is treated as incomplete, never CLEAR.
  const horizon=now.getTime()+45*day;
  const active=(events:OfficialMacroEvent[]|null)=>events?.some(event=>{
    const date=Date.parse(event.easternDate+"T00:00:00Z");
    return date>=now.getTime()-2*day&&date<=horizon;
  })??false;
  return composeOfficialMacroCalendar(active(b)?b:null,active(f)?f:null,now);
}
