/**
 * Source-verified, daily (NOT intraday) macro context for XAUUSD.
 * No invented economic-surprise forecasts, no external model, no order signals.
 * Treasury yields are percent yields, ECB EUR/USD is USD per 1 EUR.
 */
import {assessUsNewsGuard,type UsMacroCalendar,type UsMacroEvent} from "./us-macro-high-impact.ts";

export const GOLD_FUNDAMENTAL_SOURCE_URLS={
  nominal:"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=",
  real:"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_real_yield_curve&field_tdr_date_value_month=",
  eurusd:"https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml",
  fed:"https://www.federalreserve.gov/feeds/press_monetary.xml",
} as const;
type TwoDay={latestDate:string;previousDate:string};
export type TreasuryNominal=TwoDay&{
  yield2y:number;previousYield2y:number;yield10y:number;previousYield10y:number;
};
export type TreasuryReal=TwoDay&{real10y:number;previousReal10y:number};
export type EuroUsd=TwoDay&{latest:number;previous:number};
export type FedHeadline={title:string;publishedAt:string;url:string};
export type GoldFundamentalEvidence={
  version:"GOLD_OFFICIAL_MACRO_EVIDENCE_V1";checkedAtUTC:string;
  nominal:TreasuryNominal|null;real:TreasuryReal|null;eurusd:EuroUsd|null;
  fedHeadlines:FedHeadline[];
  sources:{treasury:"AVAILABLE"|"UNAVAILABLE";real:"AVAILABLE"|"UNAVAILABLE";
    ecb:"AVAILABLE"|"UNAVAILABLE";fed:"AVAILABLE"|"UNAVAILABLE"};
  forecastActualAvailable:false;liveMarketFeed:false;tradeReady:false;
};
export type GoldFundamentalOutlook={
  bias:"BUY"|"SELL"|"WAIT";
  confidence:"LOW"|"LOW_MODERATE"|"NOT_ESTIMATED";
  event:UsMacroEvent|null;reason:string;signals:{
    yield2yBps:number|null;yield10yBps:number|null;real10yBps:number|null;
    eurUsdPct:number|null;
  };
  sourceVerified:boolean;newsBlackout:boolean;entry:"WAIT";
  forecastActualVerified:false;tradeReady:false;
};
const safeNumber=(x:string):number|null=>{
  if(!/^-?\d+(?:\.\d+)?$/.test(x.trim()))return null;
  const n=Number(x);return Number.isFinite(n)&&n>-10&&n<100?n:null;
};
const dateMs=(s:string)=>Date.parse(s+"T00:00:00Z");
function freshDates(rows:TwoDay[],now:Date){
  const sorted=rows.filter(row=>{
    const ms=dateMs(row.latestDate),prev=dateMs(row.previousDate);
    return Number.isFinite(ms)&&Number.isFinite(prev)&&
      ms<=now.valueOf()+86400_000&&now.valueOf()-ms<=5*86400_000&&
      ms>prev&&ms-prev<=8*86400_000;
  });
  return sorted.length>0;
}
function xmlVal(entry:string,name:string):string|null{
  const re=new RegExp("<(?:d:)?"+name+"(?:\\s[^>]*)?>([^<]+)</(?:d:)?"+name+">","i");
  return re.exec(entry)?.[1]?.trim()??null;
}
export function parseTreasuryCurve(xml:string,kind:"NOMINAL"|"REAL",now:Date){
  if(!xml.includes("<entry>")||xml.length>1_000_000)throw Error("Treasury XML not valid or too large");
  const hits=[...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].slice(0,75);
  const data=new Map<string,number[]>();
  for(const hit of hits){
    const entry=hit[1];
    const date=(xmlVal(entry,"NEW_DATE")??"").slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(dateMs(date)))continue;
    const fields=kind==="NOMINAL"?["BC_2YEAR","BC_10YEAR"]:["TC_10YEAR"];
    const numbers=fields.map(field=>safeNumber(xmlVal(entry,field)??""));
    if(numbers.some(n=>n===null))continue;
    data.set(date,numbers as number[]);
  }
  const sorted=[...data.entries()].sort((a,b)=>b[0].localeCompare(a[0]));
  if(sorted.length<2)throw Error("Treasury needs two reported sessions");
  const [latest,previous]=sorted;
  if(!freshDates([{latestDate:latest[0],previousDate:previous[0]}],now))
    throw Error("Treasury history stale or malformed");
  if(kind==="REAL")return {latestDate:latest[0],previousDate:previous[0],
    real10y:latest[1][0],previousReal10y:previous[1][0]};
  return {latestDate:latest[0],previousDate:previous[0],
    yield2y:latest[1][0],previousYield2y:previous[1][0],
    yield10y:latest[1][1],previousYield10y:previous[1][1]};
}
export function parseEcbEuroUsd(xml:string,now:Date):EuroUsd{
  if(!xml.includes("Cube")||xml.length>450_000)throw Error("ECB XML invalid");
  const rates=new Map<string,number>();
  for(const hit of xml.matchAll(/<Cube\b[^>]*\btime=['"](\d{4}-\d{2}-\d{2})['"][^>]*>([\s\S]*?)<\/Cube>/g)){
    const inner=hit[2];
    const tag=/<Cube\b[^>]*\bcurrency=['"]USD['"][^>]*\/>/i.exec(inner)?.[0];
    const rate=tag?/\brate=['"]([^'"]+)['"]/i.exec(tag)?.[1]:null;
    const v=rate?safeNumber(rate):null;
    if(v!==null&&v>0.1&&v<5)rates.set(hit[1],v);
  }
  const sorted=[...rates.entries()].sort((a,b)=>b[0].localeCompare(a[0]));
  if(sorted.length<2)throw Error("ECB needs 2 session observations");
  const [latest,previous]=sorted;
  if(!freshDates([{latestDate:latest[0],previousDate:previous[0]}],now))
    throw Error("ECB latest rate stale");
  return {latestDate:latest[0],previousDate:previous[0],
    latest:latest[1],previous:previous[1]};
}
function xmlText(raw:string):string{
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1")
    .replace(/<[^>]+>/g,"").replace(/&amp;/g,"&")
    .replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'")
    .replace(/&lt;/g,"<").replace(/&gt;/g,">")
    .replace(/\s+/g," ").trim().slice(0,170);
}
export function parseFedPolicyHeadlines(xml:string,now:Date):FedHeadline[]{
  if(!xml.includes("<rss")&&!xml.includes("<item"))throw Error("Fed RSS missing");
  if(xml.length>500_000)throw Error("Fed RSS oversize");
  const result:FedHeadline[]=[];
  for(const item of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
    const raw=item[1];
    const title=xmlText(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i.exec(raw)?.[1]??"");
    const link=xmlText(/<link(?:\s[^>]*)?>([\s\S]*?)<\/link>/i.exec(raw)?.[1]??"");
    const published=xmlText(/<pubDate(?:\s[^>]*)?>([\s\S]*?)<\/pubDate>/i.exec(raw)?.[1]??"");
    const ms=Date.parse(published);
    if(!title||!Number.isFinite(ms)||ms>now.valueOf()+60_000||
      now.valueOf()-ms>30*86400_000)continue;
    let url:URL;
    try{url=new URL(link);}catch{continue;}
    if(url.protocol!=="https:"||url.hostname!=="www.federalreserve.gov"||
      !url.pathname.startsWith("/newsevents/pressreleases/"))continue;
    result.push({title,publishedAt:new Date(ms).toISOString(),url:url.href});
    if(result.length===4)break;
  }
  return result.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
}
const r=(v:number)=>Math.round(v*100)/100;
const sign=(value:number,threshold:number):1|-1|0=>
  value>=threshold?1:value<=-threshold?-1:0;
export function assessOfficialGoldFundamental(
  data:GoldFundamentalEvidence|null,calendar:UsMacroCalendar|null,
  now:Date=new Date(),
):GoldFundamentalOutlook{
  const t=now.valueOf();
  if(!Number.isFinite(t))throw Error("Invalid clock");
  const empty=(reason:string,event:UsMacroEvent|null=null,newsBlackout=false):
    GoldFundamentalOutlook=>({
      bias:"WAIT",confidence:"NOT_ESTIMATED",event,reason,
      signals:{yield2yBps:null,yield10yBps:null,real10yBps:null,eurUsdPct:null},
      sourceVerified:false,newsBlackout,entry:"WAIT",
      forecastActualVerified:false,tradeReady:false,
    });
  const guard=assessUsNewsGuard(calendar,now);
  if(!calendar||calendar.source!=="OFFICIAL_BLS_FED"||
     guard.status==="CALENDAR_UNVERIFIED")
    return empty("Kalender ekonomi resmi atau cakupan sumber belum lengkap.");
  const upcoming=calendar.events
    .filter(e=>{
      const time=Date.parse(e.atUTC);
      return Number.isFinite(time)&&
        (e.allDayEastern
          ?time>=t-86400_000&&time<=t+72*3600_000
          :time>=t-3*3600_000&&time<=t+72*3600_000);
    })
    .sort((a,b)=>Math.abs(Date.parse(a.atUTC)-t)-Math.abs(Date.parse(b.atUTC)-t));
  const event=guard.activeEvent??upcoming[0]??null;
  const blackout=guard.status==="BLACKOUT";
  if(!event)return empty("Belum ada event resmi relevan di 72 jam ke depan.");
  if(!data||data.version!=="GOLD_OFFICIAL_MACRO_EVIDENCE_V1"||
     data.tradeReady!==false||data.liveMarketFeed!==false||
     data.forecastActualAvailable!==false||
     !Number.isFinite(Date.parse(data.checkedAtUTC))||
     Date.parse(data.checkedAtUTC)>t+30_000||t-Date.parse(data.checkedAtUTC)>20*60_000||
     !data.nominal||!data.eurusd||
     data.sources.treasury!=="AVAILABLE"||data.sources.ecb!=="AVAILABLE")
    return empty("Data yield Treasury atau proksi USD ECB belum tersedia/segar.",event,blackout);
  const nom=data.nominal,fx=data.eurusd;
  if(!freshDates([nom,fx],now))return empty(
    "Tanggal data Treasury/ECB terlalu lama atau tidak masuk akal.",event,blackout);
  const y2=r((nom.yield2y-nom.previousYield2y)*100);
  const y10=r((nom.yield10y-nom.previousYield10y)*100);
  const usdPct=r((fx.latest/fx.previous-1)*100);
  if(![y2,y10,usdPct].every(Number.isFinite)||fx.previous<=0)
    return empty("Nilai yield/FX tidak valid.",event,blackout);
  const real=data.real&&data.sources.real==="AVAILABLE"&&freshDates([data.real],now)
    ?r((data.real.real10y-data.real.previousReal10y)*100):null;
  const sy2=sign(y2,2),sy10=sign(y10,2);
  // EURUSD falling means a stronger USD proxy, which is a bearish Gold input.
  const sfx=sign(-usdPct,.12);
  const sreal=real===null?0:sign(real,2);
  const bearish=sfx===1&&(sy2===1||sy10===1)&&sy2!==-1&&sy10!==-1&&sreal!==-1;
  const bullish=sfx===-1&&(sy2===-1||sy10===-1)&&sy2!==1&&sy10!==1&&sreal!==1;
  const bias=bearish?"SELL":bullish?"BUY":"WAIT";
  const alignedBoth=bias!=="WAIT"&&sy2===sy10&&sy2!==0;
  return {
    bias,confidence:bias==="WAIT"?"NOT_ESTIMATED":
      alignedBoth&&sreal===(bias==="SELL"?1:-1)?"LOW_MODERATE":"LOW",
    event,
    reason:bias==="WAIT"
      ?"Yield Treasury dan proksi USD belum satu arah; bias tidak dipaksakan."
      :bias+" BIAS dari yield Treasury dan proksi dolar ECB yang saling mendukung. "+
        "Bukan prediksi angka "+event.kind+" atau interpretasi hasil rilis.",
    signals:{yield2yBps:y2,yield10yBps:y10,real10yBps:real,eurUsdPct:usdPct},
    sourceVerified:true,newsBlackout:blackout,entry:"WAIT",
    forecastActualVerified:false,tradeReady:false,
  };
}
