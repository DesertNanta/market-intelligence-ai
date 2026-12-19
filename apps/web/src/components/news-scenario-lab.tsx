"use client";

import {useEffect,useState} from "react";
import {analyzeInflationRelease,type NewsKind} from "@/lib/news-scenario";
import {assessUsNewsGuard,type UsMacroCalendar,type UsMacroEvent} from "@/lib/us-macro-high-impact";

type CalendarPayload={ok:boolean;calendar?:UsMacroCalendar;liveReleaseFeed?:boolean};
const pct=(v:string):number|null=>{
  if(!v.trim())return null;
  const n=Number(v.trim().replace(",","."));
  return Number.isFinite(n)?n:NaN;
};
const wita=(v:string)=>new Date(v).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",year:"numeric",month:"short",day:"numeric",
  hour:"2-digit",minute:"2-digit",
})+" WITA";

export function NewsScenarioLab(){
  const [kind,setKind]=useState<NewsKind>("PPI");
  const [calendar,setCalendar]=useState<UsMacroCalendar|null>(null);
  const [calendarError,setCalendarError]=useState("");
  const [now,setNow]=useState(0);
  const [previous,setPrevious]=useState("");
  const [forecast,setForecast]=useState("");
  const [actual,setActual]=useState("");
  const [contextPrevious,setContextPrevious]=useState("");
  const [contextLatest,setContextLatest]=useState("");
  const [pcePrevious,setPcePrevious]=useState("");
  const [pceLatest,setPceLatest]=useState("");
  const [actualSource,setActualSource]=useState("");
  const [actualAcknowledged,setActualAcknowledged]=useState(false);
  const [priceConfirmed,setPriceConfirmed]=useState(false);
  const [spreadChecked,setSpreadChecked]=useState(false);
  useEffect(()=>{
    const timer=window.setTimeout(()=>setNow(Date.now()),0);
    const clock=window.setInterval(()=>setNow(Date.now()),15_000);
    const controller=new AbortController();
    const load=async()=>{
      try{
        const response=await fetch("/api/macro/us-high-impact",{
          cache:"no-store",credentials:"same-origin",signal:controller.signal,
        });
        const payload=await response.json() as CalendarPayload;
        if(!response.ok||!payload.ok||payload.calendar?.source!=="OFFICIAL_BLS_FED"||
           payload.liveReleaseFeed!==false||payload.calendar.status!=="AVAILABLE")
          throw Error("Kalender resmi belum lengkap.");
        setCalendar(payload.calendar);setCalendarError("");
        const next=payload.calendar.events.filter(e=>
          (e.kind==="PPI"||e.kind==="CPI")&&
          Date.parse(e.atUTC)>=Date.now()-45*60_000 &&
          !e.allDayEastern).sort((a,b)=>a.atUTC.localeCompare(b.atUTC))[0];
        if(next)setKind(next.kind as NewsKind);
      }catch{
        if(!controller.signal.aborted){
          setCalendar(null);
          setCalendarError("Kalender resmi belum tersedia. Semua kandidat entry tetap WAIT.");
        }
      }
    };
    void load();
    return ()=>{controller.abort();window.clearTimeout(timer);window.clearInterval(clock);};
  },[]);
  const changes=()=>{
    setPrevious("");setForecast("");setActual("");setContextPrevious("");
    setContextLatest("");setActualSource("");setActualAcknowledged(false);
    setPriceConfirmed(false);setSpreadChecked(false);
  };
  const activeCalendar=calendar?.events.filter((e):e is UsMacroEvent=>
    e.kind===kind&&!e.allDayEastern &&
    Number.isFinite(Date.parse(e.atUTC)) &&
    Date.parse(e.atUTC)>=now-12*3600_000)
    .sort((a,b)=>a.atUTC.localeCompare(b.atUTC))[0]??null;
  const guard=assessUsNewsGuard(calendar,new Date(now>0?now:0));
  const windowPassed=now>0 && !!activeCalendar &&
    now>=Date.parse(activeCalendar.atUTC)+45*60_000 &&
    guard.status==="NO_BLACKOUT_DETECTED";
  const sourceConfirmed=actualAcknowledged&&actualSource.trim().length>=8;
  const result=analyzeInflationRelease({
    previous:pct(previous),forecast:pct(forecast),actual:pct(actual),
    ppiPrevious:pct(contextPrevious),ppiLatest:pct(contextLatest),
    corePcePrevious:pct(pcePrevious),corePceLatest:pct(pceLatest),
    priceConfirmed,spreadChecked,
    releaseWindowPassed:windowPassed,actualSourceConfirmed:sourceConfirmed,
  },kind);
  const fields=[
    [`${kind==="PPI"?"Headline PPI":"Core CPI"} previous (%)`,previous,setPrevious],
    [`${kind==="PPI"?"Headline PPI":"Core CPI"} forecast (%)`,forecast,setForecast],
    [`${kind==="PPI"?"Headline PPI":"Core CPI"} actual (%)`,actual,setActual],
    [`${kind==="PPI"?"Core PPI":"PPI"} previous (%) · konteks`,contextPrevious,setContextPrevious],
    [`${kind==="PPI"?"Core PPI":"PPI"} latest (%) · konteks`,contextLatest,setContextLatest],
    ["Core PCE previous (%) · konteks",pcePrevious,setPcePrevious],
    ["Core PCE latest (%) · konteks",pceLatest,setPceLatest],
  ] as const;
  return <section className="space-y-5 rounded-2xl border border-cyan-400/20 bg-slate-900/60 p-4 sm:p-5"
    aria-label="News Intelligence PPI CPI dengan pengaman rilis">
    <div>
      <h2 className="text-lg font-bold text-white">News Intelligence · PPI / CPI</h2>
      <p className="mt-1 text-sm leading-6 text-slate-400">
        Skenario makro berbasis data actual vs forecast. Jadwal dibaca dari BLS/Fed;
        forecast konsensus dan hasil actual belum diambil otomatis. Semua input angka di bawah
        adalah data manual, bukan data live yang sudah diverifikasi oleh server.
      </p>
    </div>
    <label className="block text-xs text-slate-300">Jenis berita
      <select value={kind} onChange={e=>{setKind(e.target.value as NewsKind);changes();}}
        className="mt-1 w-full rounded-lg border border-white/15 bg-slate-950 p-2 text-sm text-white">
        <option value="PPI">PPI · Producer Price Index</option>
        <option value="CPI">CPI · Core Consumer Price Index</option>
      </select>
    </label>
    <div className="rounded-lg border border-white/10 bg-white/[.025] p-3 text-xs leading-5 text-slate-300">
      <p className="font-semibold text-slate-100">Jadwal resmi {kind}</p>
      <p className="mt-1">{activeCalendar
        ?`${activeCalendar.label} · ${wita(activeCalendar.atUTC)}`:
        "Belum ditemukan jadwal yang cocok dari kalender yang terverifikasi."}</p>
      <p className="mt-1">Pengaman berita: {guard.status.replaceAll("_"," ")} ·
        {windowPassed?" periode risiko telah berlalu.":" belum ada izin menganggap rilis aman."}</p>
      {calendarError&&<p role="alert" className="mt-1 text-amber-200">{calendarError}</p>}
      <a className="mt-2 inline-block text-cyan-300 underline" href="https://www.bls.gov/schedule/news_release/bls.ics"
        target="_blank" rel="noreferrer">Periksa jadwal resmi BLS</a>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([label,value,setter])=><label key={label} className="text-xs text-slate-300">
        {label}<input inputMode="decimal" value={value} onChange={e=>setter(e.target.value)}
          placeholder="Angka persen tanpa tanda %" className="mt-1 w-full rounded-lg border border-white/15 bg-slate-950 p-2 text-sm text-white"/>
      </label>)}
      <label className="text-xs text-slate-300">Sumber actual dan waktu pemeriksaan manual
        <input value={actualSource} onChange={e=>setActualSource(e.target.value)}
          placeholder="Contoh: BLS, dicek 15 Des 2026 21.31 WITA"
          className="mt-1 w-full rounded-lg border border-white/15 bg-slate-950 p-2 text-sm text-white"/>
      </label>
    </div>
    <div className="space-y-2 text-xs leading-5 text-slate-300">
      <label className="flex gap-2"><input type="checkbox" checked={actualAcknowledged}
        onChange={e=>setActualAcknowledged(e.target.checked)}/>
        Saya memeriksa sendiri nilai actual di sumber resmi. Kotak ini bukan verifikasi server.</label>
      <label className="flex gap-2"><input type="checkbox" checked={priceConfirmed}
        onChange={e=>setPriceConfirmed(e.target.checked)}/>
        Candle reaksi harga terkonfirmasi setelah rilis; bukan hanya spike awal.</label>
      <label className="flex gap-2"><input type="checkbox" checked={spreadChecked}
        onChange={e=>setSpreadChecked(e.target.checked)}/>
        Spread/slippage broker diperiksa dan sesuai batas risiko saya.</label>
    </div>
    <div className="rounded-xl border border-white/10 bg-slate-950/70 p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
        {result.phase} · Bias makro: {result.bias}
      </p>
      <p className="mt-2 text-2xl font-bold text-white">{result.decision.replaceAll("_"," ")}</p>
      <p className="mt-1 text-xs text-slate-400">Surprise actual − forecast: {result.surprise===null
        ?"Tidak tersedia":result.surprise.toFixed(3)+" percentage point"}</p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs leading-5 text-slate-300">
        {result.reasons.map((reason,i)=><li key={i}>{reason}</li>)}
      </ul>
    </div>
    <p className="text-xs leading-5 text-amber-200">
      Kandidat adalah skenario riset, bukan sinyal eksekusi broker; tidak ada auto-order,
      profit terjamin, atau probabilitas kemenangan 81% teruji. News NFP/FOMC/PCE lain
      tetap diperiksa pada kalender high impact, bukan dipaksakan memakai aturan CPI/PPI.
    </p>
  </section>;
}
