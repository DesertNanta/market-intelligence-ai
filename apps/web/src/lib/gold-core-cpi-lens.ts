/**
 * Source-traceable Core CPI "surprise" analysis reconstructed from the exact
 * TikTok the owner submitted on 2026-12-14:
 * https://www.tiktok.com/@el.narendra15/video/7718650758643633409
 *
 * Video example: core CPI m/m previous 0.3%, estimate 0.2%;
 * PPI m/m previous 1.4%, estimate 0.3%; core PCE 0.3%.
 * Its "81% DOVISH" is UNCALIBRATED, pre-release BUY without visible SL
 * is NOT REPRODUCED. Equality at forecast is NEUTRAL, not auto-SELL.
 * Future figures MUST come from a dated economic data source, not this video.
 */
import type {UsMacroCalendar} from "./us-macro-high-impact.ts";
export type EconMetric="CORE_CPI_MOM"|"PPI_MOM"|"CORE_PCE_MOM"|"CPI_YOY";
export type EconObservation={
  metric:EconMetric;title:string;period:string|null;
  releaseAtUTC:string;estimate:number|null;previous:number|null;
  actual:number|null;source:"EODHD_ECONOMIC_EVENTS"|"OFFICIAL_BLS_SCHEDULE";
};
export type CpiLens={
  version:"GOLD_CORE_CPI_NEWS_LENS_V1";
  phase:"UNAVAILABLE"|"SCHEDULE_ONLY"|"SCHEDULE_UNVERIFIED"|"PRE_RELEASE"|
    "BLACKOUT"|"POST_RELEASE"|"NO_CPI_EVENT";
  event:EconObservation|null;supports:EconObservation[];
  officialScheduleMatched:boolean;
  context:"DISINFLATION_EXPECTED"|"INFLATION_EXPECTED"|"NEUTRAL"|"UNKNOWN";
  direction:"GOLD_UP_PRESSURE"|"GOLD_DOWN_PRESSURE"|"NEUTRAL"|"WAIT";
  deltaActualForecast:number|null;minutesToRelease:number|null;
  evidence:"PROVIDER_REPORTED"|"PROVIDER_MISSING";
  reasons:string[];checkedAtUTC:string;
  confidence:null;entry:null;stopLoss:null;takeProfit:null;
  orderAction:"WAIT";tradeReady:false;automaticOrders:false;
};
const numeric=(value:unknown):number|null=>{
  if(value===null||value===undefined||value==="")return null;
  if(typeof value!=="string"&&typeof value!=="number")return null;
  if(typeof value==="string"&&!/^-?\d+(?:\.\d+)?$/.test(value.trim()))return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>=-20&&n<=40?n:null;
};
function providerTimestamp(value:unknown):string|null{
  if(typeof value!=="string")return null;
  const s=value.trim();
  const iso=/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:Z)?$/.test(s)
    ?s.replace(" ","T").replace(/Z?$/,"Z"):s;
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(iso))
    return null;
  const t=Date.parse(iso);
  return Number.isFinite(t)&&new Date(t).getUTCFullYear()>=2020
    ?new Date(t).toISOString():null;
}
export function classifyNewsMetric(
  title:string,comparison:unknown,
):EconMetric|null{
  const s=title.toLowerCase().replace(/[_–]/g," ");
  const cmp=typeof comparison==="string"?comparison.toLowerCase().trim():"";
  const mom=cmp==="mom"||/m\/m|month[ -]on[ -]month|\bmonthly\b|\bmom\b/i.test(s);
  const yoy=cmp==="yoy"||/y\/y|year[ -]on[ -]year|\byearly\b|\byoy\b/i.test(s);
  if(yoy)return !/\bcore\b/.test(s)&&
    /\bcpi\b|consumer price index|inflation rate/.test(s)?"CPI_YOY":null;
  if(!mom)return null;
  if(/\bcore\b/.test(s)&&
    /\bcpi\b|consumer prices?|inflation rate/.test(s))
    return "CORE_CPI_MOM";
  if(/\bppi\b|producer price index|producer prices/.test(s))return "PPI_MOM";
  if(/\bcore\b/.test(s)&&/\bpce\b|personal consumption expenditure/.test(s))
    return "CORE_PCE_MOM";
  return null;
}
export function parseEodhdCpiObservations(
  raw:unknown,now:Date=new Date(),
):EconObservation[]{
  if(!Array.isArray(raw)||raw.length>1000)throw Error("Invalid economic events");
  const unique=new Map<string,EconObservation>();
  for(const o of raw){
    if(!o||typeof o!=="object"||Array.isArray(o))continue;
    const rec=o as Record<string,unknown>;
    if(rec.country!=="US"||typeof rec.type!=="string"||rec.type.length>125)
      continue;
    const metric=classifyNewsMetric(rec.type,rec.comparison);
    const stamp=providerTimestamp(rec.date);
    if(!metric||!stamp||Math.abs(Date.parse(stamp)-+now)>100*86400_000)
      continue;
    const period=typeof rec.period==="string"&&rec.period.length<=40
      ?rec.period:null;
    const obs:EconObservation={
      metric,title:rec.type,period,releaseAtUTC:stamp,
      estimate:numeric(rec.estimate),previous:numeric(rec.previous),
      actual:numeric(rec.actual),source:"EODHD_ECONOMIC_EVENTS",
    };
    const key=metric+"|"+stamp+"|"+(period??"");
    if(!unique.has(key))unique.set(key,obs);
  }
  return [...unique.values()].sort((a,b)=>
    a.releaseAtUTC.localeCompare(b.releaseAtUTC)||
    a.metric.localeCompare(b.metric));
}
const rounded=(n:number)=>Math.round(n*1000)/1000;
export function buildCoreCpiNewsLens(
  observations:EconObservation[],official:UsMacroCalendar|null,
  now:Date=new Date(),reasonIfMissing="Economic Events tidak tersedia.",
):CpiLens{
  if(!Number.isFinite(+now))throw Error("Invalid clock");
  const empty=(phase:CpiLens["phase"],reason:string):CpiLens=>({
    version:"GOLD_CORE_CPI_NEWS_LENS_V1",phase,
    event:null,supports:[],officialScheduleMatched:false,
    context:"UNKNOWN",direction:"WAIT",deltaActualForecast:null,
    minutesToRelease:null,evidence:"PROVIDER_MISSING",reasons:[reason],
    checkedAtUTC:now.toISOString(),confidence:null,entry:null,stopLoss:null,
    takeProfit:null,orderAction:"WAIT",tradeReady:false,automaticOrders:false,
  });
  const cpis=observations.filter(e=>e.metric==="CORE_CPI_MOM")
    .filter(e=>Math.abs(Date.parse(e.releaseAtUTC)-+now)<=40*86400_000);
  const upcoming=cpis.filter(e=>Date.parse(e.releaseAtUTC)>=+now)
    .sort((a,b)=>a.releaseAtUTC.localeCompare(b.releaseAtUTC));
  const past=cpis.filter(e=>Date.parse(e.releaseAtUTC)<+now)
    .sort((a,b)=>b.releaseAtUTC.localeCompare(a.releaseAtUTC));
  // Keep the just-released CPI in view up to 72h, rather than jumping to
  // next month's forecast while the user is inspecting actual vs estimate.
  const event=past.find(e=>+now-Date.parse(e.releaseAtUTC)<3*86400_000)
    ??upcoming[0]??null;
  if(!event){
    // Free OFFICIAL schedule still provides a real countdown even when
    // EODHD Economic Events isn't included in the user's subscription.
    // It never invents core CPI actual, previous or consensus.
    const schedules=official?.source==="OFFICIAL_BLS_FED"&&
      official.status==="AVAILABLE"
      ?official.events.filter(e=>e.kind==="CPI"&&!e.allDayEastern
        &&Number.isFinite(Date.parse(e.atUTC))
        &&Date.parse(e.atUTC)>+now-2*86400_000)
        .sort((a,b)=>a.atUTC.localeCompare(b.atUTC)):[];
    const recent=schedules.filter(e=>Date.parse(e.atUTC)<+now)
      .sort((a,b)=>b.atUTC.localeCompare(a.atUTC))[0];
    const scheduled=recent??schedules.find(e=>Date.parse(e.atUTC)>=+now);
    if(!scheduled)return empty(observations.length?"NO_CPI_EVENT":"UNAVAILABLE",
      reasonIfMissing);
    const minutes=Math.ceil((Date.parse(scheduled.atUTC)-+now)/60_000);
    const phase=minutes<=30&&minutes> -45?"BLACKOUT":
      minutes<= -45?"POST_RELEASE":"SCHEDULE_ONLY";
    return {...empty(phase,reasonIfMissing),
      event:{metric:"CORE_CPI_MOM",title:"CPI resmi (termasuk Core CPI m/m)",
        period:null,releaseAtUTC:scheduled.atUTC,estimate:null,
        previous:null,actual:null,source:"OFFICIAL_BLS_SCHEDULE"},
      officialScheduleMatched:true,minutesToRelease:minutes,
      reasons:["Jadwal CPI diverifikasi dari BLS, tetapi angka Core CPI forecast/actual tidak tersedia dari Economic Events.",
        "Tidak menggunakan contoh 0,2% dari video sebagai forecast saat ini."]};
  }
  const ts=Date.parse(event.releaseAtUTC);
  const officialMatch=official?.status==="AVAILABLE"&&
    official.source==="OFFICIAL_BLS_FED"&&
    official.events.some(e=>e.kind==="CPI"&&!e.allDayEastern&&
      Math.abs(Date.parse(e.atUTC)-ts)<=90*60_000);
  const supplements=observations.filter(o=>o.metric!=="CORE_CPI_MOM"&&
    Date.parse(o.releaseAtUTC)<ts&&
    ts-Date.parse(o.releaseAtUTC)<45*86400_000);
  const supports:(EconObservation)[]=[];
  for(const key of ["PPI_MOM","CORE_PCE_MOM","CPI_YOY"] as const){
    const match=supplements.filter(e=>e.metric===key)
      .sort((a,b)=>b.releaseAtUTC.localeCompare(a.releaseAtUTC))[0];
    if(match)supports.push(match);
  }
  const supportingReasons:string[]=[];
  for(const support of supports){
    const basis=support.actual??support.estimate;
    if(basis===null||support.previous===null)continue;
    const movement=basis<support.previous?"menurun":
      basis>support.previous?"meningkat":"stabil";
    const name=support.metric==="PPI_MOM"?"PPI m/m":
      support.metric==="CORE_PCE_MOM"?"Core PCE m/m":"CPI y/y";
    const basisName=support.actual!==null?"aktual":"forecast";
    supportingReasons.push(name+" "+basisName+" "+basis.toFixed(2)+
      "% versus previous "+support.previous.toFixed(2)+"% ("+movement+
      "). Faktor pendukung, bukan sinyal entry.");
  }
  const context=event.estimate===null||event.previous===null
    ?"UNKNOWN":event.estimate<event.previous?"DISINFLATION_EXPECTED":
      event.estimate>event.previous?"INFLATION_EXPECTED":"NEUTRAL";
  const minutes=Math.ceil((ts-+now)/60_000);
  const base:CpiLens={...empty("PRE_RELEASE",""),
    event,supports,context,officialScheduleMatched:Boolean(officialMatch),
    evidence:"PROVIDER_REPORTED",minutesToRelease:minutes,reasons:[]};
  if(!officialMatch)
    return {...base,phase:"SCHEDULE_UNVERIFIED",reasons:[
      "Jam event EODHD belum cocok dengan kalender resmi BLS.",
      "Jangan menganggap hasil atau countdown sudah terverifikasi."]};
  const remarks:string[]=[];
  if(context==="DISINFLATION_EXPECTED")
    remarks.push("Konsensus Core CPI lebih rendah dari sebelumnya: konteks dovish, bukan prediksi angka aktual.");
  else if(context==="INFLATION_EXPECTED")
    remarks.push("Konsensus Core CPI lebih tinggi dari sebelumnya: konteks hawkish, bukan konfirmasi Gold SELL.");
  else remarks.push("Konsensus Core CPI belum memberi perbedaan yang cukup jelas.");
  if(minutes>30)
    return {...base,phase:"PRE_RELEASE",reasons:[
      ...remarks,...supportingReasons,
      "Persiapkan skenario aktual lebih rendah / sama / lebih tinggi dari forecast."]};
  if(minutes> -45)
    return {...base,phase:"BLACKOUT",reasons:[
      ...remarks,...supportingReasons,
      "Jendela volatilitas news aktif (30 menit sebelum hingga 45 menit setelah rilis). Entry WAIT."]};
  // Provider reports actual/consensus, but this app has no official actual
  // cross-check and no pre-release consensus archive; do not mark verified.
  if(event.actual===null||event.estimate===null)
    return {...base,phase:"POST_RELEASE",direction:"WAIT",reasons:[
      "Aktual atau forecast belum tersedia dari penyedia data. Jangan memperkirakannya."]};
  const surprise=rounded(event.actual-event.estimate);
  const direction=Math.abs(surprise)<.0005?"NEUTRAL":
    surprise<0?"GOLD_UP_PRESSURE":"GOLD_DOWN_PRESSURE";
  return {...base,phase:"POST_RELEASE",direction,
    deltaActualForecast:surprise,
    reasons:direction==="NEUTRAL"?[
      "Aktual sama dengan forecast. Video memberi SELL saat sama, tetapi surprise ekonomi nol sehingga aplikasi menahan arah.",
      "Angka EODHD masih memerlukan pengecekan ke rilis resmi BLS."]:
      ["Core CPI aktual "+(surprise<0?"di bawah":"di atas")+" konsensus sebesar "+
        Math.abs(surprise).toFixed(3)+" poin persentase. Potensi tekanan "+
        (surprise<0?"naik":"turun")+" pada Gold, bukan entry terkonfirmasi.",
       "Data aktual penyedia belum dicocokkan dengan publikasi resmi BLS.",
       "Perhatikan komponen lain, USD/yield, spread, serta candle MT5 setelah news."]};
}
