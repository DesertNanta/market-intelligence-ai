"use client";

import {useEffect,useState} from "react";
import {CalendarClock,ShieldAlert} from "lucide-react";
import {OfficialMacroReminderPanel} from "@/components/official-macro-reminder-panel";
import {
  newsScenario,assessUsNewsGuard,interpretUsMacroSurprise,
  type UsMacroCalendar,type UsNewsGuard,
} from "@/lib/us-macro-high-impact";

type Response={
  ok:boolean;calendar:UsMacroCalendar;guard:UsNewsGuard;
  liveReleaseFeed:false;tradeReady:false;
};
const wita=(stamp:string)=>new Date(stamp).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",dateStyle:"medium",timeStyle:"short",
})+" WITA";
const easternDay=(stamp:number)=>new Intl.DateTimeFormat("en-CA",{
  timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",
}).formatToParts(new Date(stamp)).filter(p=>["year","month","day"].includes(p.type))
  .reduce((acc,p)=>({...acc,[p.type]:p.value}),{} as Record<string,string>);
const formatEasternDay=(stamp:number)=>{
  const d=easternDay(stamp);
  return d.day+"/"+d.month+"/"+d.year;
};
const sameEasternDay=(left:number,right:number)=>
  formatEasternDay(left)===formatEasternDay(right);
const number=(value:number|null)=>
  value===null?"BELUM TERSEDIA":value.toLocaleString("id-ID",{maximumFractionDigits:3});

/**
 * Purely observed news calendar, never a release-time order trigger.
 * Auto-refreshed at a bounded cadence in the foreground only.
 */
export function UsMacroNewsPanel(){
  const [calendar,setCalendar]=useState<UsMacroCalendar|null>(null);
  const [error,setError]=useState("");
  const [checkedAt,setCheckedAt]=useState<string|null>(null);
  const [loading,setLoading]=useState(false);
  const [now,setNow]=useState(0);
  useEffect(()=>{
    let alive=true,working=false;
    const load=async()=>{
      if(!alive||working||document.visibilityState!=="visible")return;
      working=true;
      if(alive)setLoading(true);
      try{
        const res=await fetch("/api/macro/us-high-impact",{
          credentials:"same-origin",cache:"no-store",
          headers:{Accept:"application/json"},signal:AbortSignal.timeout(11000),
        });
        const payload=await res.json() as Response;
        if(!res.ok||!payload.ok||!payload.calendar||
          !["AVAILABLE","PARTIAL","UNAVAILABLE"].includes(payload.calendar.status)||
          payload.calendar.source!=="OFFICIAL_BLS_FED"||
          payload.tradeReady!==false||payload.liveReleaseFeed!==false)
          throw Error("Jadwal berita tidak dapat diverifikasi.");
        if(alive){
          setCalendar(payload.calendar);
          setCheckedAt(new Date().toISOString());
          setError("");
        }
      }catch{
        if(alive){
          setCalendar(null);
          setError("Sumber jadwal BLS/Fed atau login tidak tersedia. Jangan menganggap tidak ada berita.");
        }
      }finally{
        working=false;
        if(alive)setLoading(false);
      }
    };
    void load();
    const refresh=window.setInterval(()=>{void load();},5*60_000);
    const firstClock=window.setTimeout(()=>setNow(Date.now()),0);
    const clock=window.setInterval(()=>setNow(Date.now()),15_000);
    const onVisibility=()=>{setNow(Date.now());void load();};
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{
      alive=false;window.clearInterval(firstClock);
      window.clearInterval(refresh);window.clearInterval(clock);
      document.removeEventListener("visibilitychange",onVisibility);
    };
  },[]);
  const stamp=now;
  const guard=assessUsNewsGuard(calendar,new Date(stamp));
  const next=(calendar?.events??[])
    .filter(event=>event.allDayEastern
      ?(sameEasternDay(Date.parse(event.atUTC),stamp)||Date.parse(event.atUTC)>stamp)
      :Date.parse(event.atUTC)>=stamp-45*60_000)
    .slice(0,10);
  return <section className="work-card p-5 md:p-6" aria-label="Kalender berita ekonomi AS dan risiko XAUUSD">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-3xl">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-cyan-200">
          <CalendarClock size={16}/> US MACRO · XAUUSD NEWS RISK
        </p>
        <h2 className="mt-2 text-xl font-semibold text-white">Berita besar & pengaman entry Gold</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Jadwal resmi BLS untuk CPI, NFP dan PPI serta hari pertemuan FOMC menurut The Fed,
          tanpa langganan. Kalender ini tidak menyediakan forecast/actual maupun
          waktu pasti pengumuman FOMC. Jadwal PCE/GDP (BEA) dan Retail Sales (US Census)
          ditambahkan jika sumber resmi terverifikasi; peristiwa mendadak belum
          tercakup. Tidak ada sinyal berita live.
        </p>
      </div>
      <span className="work-tag">{loading?"Memeriksa kalender":calendar?.status??"BELUM TERVERIFIKASI"}</span>
    </div>
    <div className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/[.035] p-4">
      <div className="flex items-center gap-2 font-semibold text-amber-100">
        <ShieldAlert size={16}/>
        {guard.status==="BLACKOUT"?"NEWS BLACKOUT · JANGAN ENTRY":
          guard.status==="NO_BLACKOUT_DETECTED"?"Tidak terdeteksi blackout dalam cakupan resmi TERBATAS":
          "NEWS UNVERIFIED · JANGAN ENTRY BERDASARKAN KALENDER"}
      </div>
      <p className="mt-2 text-xs leading-6 text-slate-300">{guard.reason}</p>
      {guard.activeEvent&&<p className="mt-2 text-sm text-amber-100">
        {guard.activeEvent.kind}: {guard.activeEvent.label} — {guard.activeEvent.allDayEastern
          ?"Tanggal "+formatEasternDay(Date.parse(guard.activeEvent.atUTC))+" di New York (jam statement belum dipastikan)":wita(guard.activeEvent.atUTC)}
      </p>}
      <p className="mt-2 text-xs text-slate-400">
        Status strategi XAUUSD tetap EXPERIMENTAL / NOT READY FOR LIVE. Tidak ada order otomatis.
        {checkedAt?" Terakhir diperiksa aplikasi: "+wita(checkedAt):""}
      </p>
    </div>
    {(calendar?.status==="AVAILABLE"||calendar?.status==="PARTIAL")&&
      <p className="mt-3 text-xs text-amber-100">
      Kalender utama: BLS {calendar.primaryCoverage?.bls??"UNVERIFIED"} ·
      Fed {calendar.primaryCoverage?.fed??"UNVERIFIED"}. 
      Sumber tambahan: BEA {calendar.supplementaryCoverage?.bea??"UNVERIFIED"} ·
      Census {calendar.supplementaryCoverage?.census??"UNVERIFIED"}.
      Sumber yang tidak tersedia tidak membuktikan tidak ada berita.
    </p>}
    {error&&<p className="mt-3 text-sm text-rose-200">{error}</p>}
    {calendar?.status==="PARTIAL"&&<p className="mt-3 text-sm text-amber-200">
      {calendar.reason} Jadwal yang tampil tetap berasal dari sumber resmi,
      tetapi cakupan belum lengkap dan pengaman entry tidak akan menyatakan aman.
    </p>}
    {calendar?.status==="UNAVAILABLE"&&<p className="mt-3 text-sm text-amber-200">
      {calendar.reason} Periksa jadwal resmi melalui tautan di bawah sebelum mempertimbangkan trading news.
    </p>}
    {(calendar?.status==="AVAILABLE"||calendar?.status==="PARTIAL")&&(
      <div className="mt-4 space-y-3">
        {next.length===0?<p className="text-sm text-slate-400">
          Belum ada jadwal kategori yang terdeteksi pada cakupan BLS/Fed yang terambil.
          Ini tidak membuktikan tidak ada berita berdampak tinggi.
        </p>:next.map(event=>(
          <article key={event.id} className="rounded-xl border border-white/10 bg-white/[.02] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="work-tag">{event.kind}</span>
              <strong className="text-sm text-slate-100">{event.label}</strong>
              <span className="text-xs text-cyan-200">{event.allDayEastern?"Rapat "+formatEasternDay(Date.parse(event.atUTC))+" waktu New York (jam pernyataan belum diketahui)":wita(event.atUTC)}</span>
            </div>
            <p className="mt-2 text-xs text-slate-300">
              Jadwal resmi saja. Forecast: {number(event.estimate)} · Aktual: {number(event.actual)} ·
              Sebelumnya: {number(event.previous)}
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-400">
              {newsScenario(event.kind)}
            </p>
            {!event.allDayEastern&&Date.parse(event.atUTC)<=stamp&&(
              <p className="mt-2 rounded-lg border border-amber-400/20 px-3 py-2 text-xs text-amber-100">
                Interpretasi aktual vs perkiraan: {interpretUsMacroSurprise(event,new Date(stamp)).text}
              </p>
            )}
          </article>
        ))}
      </div>
    )}
    {(calendar?.status==="AVAILABLE"||calendar?.status==="PARTIAL")&&
      <OfficialMacroReminderPanel events={calendar.events}/>} 
    <div className="mt-4 flex flex-wrap gap-4 text-xs text-cyan-200">
      <a href="https://www.bls.gov/schedule/" target="_blank" rel="noopener noreferrer"
        className="underline underline-offset-4">Sumber jadwal BLS resmi</a>
      <a href="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"
        target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
        Kalender FOMC resmi</a>
      <a href="https://www.bea.gov/news/schedule/full" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Kalender BEA resmi</a>
      <a href="https://www.census.gov/retail/release_schedule.html" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Kalender Retail Sales resmi</a>
    </div>
  </section>;
}
