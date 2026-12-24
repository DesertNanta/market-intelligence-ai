/** BEA PCE/GDP and US Census Retail Sales official release times; no estimates. */
import type {UsMacroEvent,UsMacroKind} from "./us-macro-high-impact.ts";
const months=["January","February","March","April","May","June","July","August","September","October","November","December"];
function textOf(html:string){return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/\s+/g," ").trim();}
function eastern(y:number,m:number,d:number,h:number,minute:number):string|null{
  const check=new Date(Date.UTC(y,m-1,d,16));
  if(y<2020||y>2100||check.getUTCFullYear()!==y||check.getUTCMonth()!==m-1||check.getUTCDate()!==d||h<0||h>23||minute<0||minute>59)return null;
  const zone=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",timeZoneName:"shortOffset",hour:"2-digit"}).formatToParts(check).find(x=>x.type==="timeZoneName")?.value??"";
  const match=/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(zone);
  if(!match)return null;
  const offset=(match[1]==="+"?1:-1)*(Number(match[2])*60+Number(match[3]??0));
  return new Date(Date.UTC(y,m-1,d,h,minute)-offset*60000).toISOString();
}
const near=(stamp:string,now:Date)=>Date.parse(stamp)>=now.valueOf()-60*86400000&&Date.parse(stamp)<=now.valueOf()+60*86400000;
const event=(source:string,kind:UsMacroKind,label:string,atUTC:string):UsMacroEvent=>({id:source+":"+kind+":"+atUTC,kind,label,atUTC,actual:null,estimate:null,previous:null,period:null,country:"US",priority:"HIGH_CATEGORY_HEURISTIC"});
export function parseBeaOfficialSchedule(html:string,now:Date,year:number):UsMacroEvent[]{
  if(html.length>2000000||!html.includes("Release Schedule")||!html.includes("Personal Income and Outlays"))throw Error("BEA calendar unverified");
  const txt=textOf(html),names=months.join("|");
  const regex=new RegExp("\\b("+names+")\\s+(\\d{1,2})\\s+(\\d{1,2}):(\\d{2})\\s*(AM|PM)\\s+N\\s*ews\\s+","gi");
  const matches=[...txt.matchAll(regex)],out=new Map<string,UsMacroEvent>();
  for(let i=0;i<matches.length;i++){
    const m=matches[i],month=months.findIndex(x=>x.toLowerCase()===m[1].toLowerCase())+1;
    const hour=Number(m[3])%12+(m[5].toUpperCase()==="PM"?12:0),stamp=eastern(year,month,Number(m[2]),hour,Number(m[4]));
    if(!stamp||!near(stamp,now))continue;
    const description=txt.slice((m.index??0)+m[0].length,matches[i+1]?.index??txt.length).split(/\bView\b/)[0].trim().slice(0,140);
    const kind:UsMacroKind|null=/^Personal Income and Outlays\b/i.test(description)?"PCE":/^GDP \((?:Advance|Second|Third) Estimate\)/i.test(description)?"GDP":null;
    if(kind)out.set(kind+stamp,event("BEA",kind,description,stamp));
  }
  return [...out.values()].sort((a,b)=>a.atUTC.localeCompare(b.atUTC));
}
export function parseCensusRetailSchedule(html:string,now:Date):UsMacroEvent[]{
  if(html.length>1500000)throw Error("Census oversized");
  const txt=textOf(html),heading="Advance Monthly Retail Trade Report",start=txt.indexOf(heading);
  if(start<0)throw Error("Census schedule missing");
  const next=txt.indexOf("Monthly Retail Trade Report",start+heading.length),part=txt.slice(start,next>start?next:start+3500);
  if(!/Release Date at\s+8:30\s*am/i.test(part))throw Error("Census release time unavailable");
  const names=months.join("|"),re=new RegExp("\\b(?:"+names+")\\s+20\\d{2}\\s+("+names+")\\s+(\\d{1,2}),\\s+(20\\d{2})\\b","gi");
  const result=new Map<string,UsMacroEvent>();
  for(const m of part.matchAll(re)){
    const month=months.findIndex(x=>x.toLowerCase()===m[1].toLowerCase())+1,stamp=eastern(Number(m[3]),month,Number(m[2]),8,30);
    if(stamp&&near(stamp,now))result.set(stamp,event("CENSUS","RETAIL_SALES","Retail Sales — Advance Monthly Retail Trade Report",stamp));
  }
  return [...result.values()].sort((a,b)=>a.atUTC.localeCompare(b.atUTC));
}
