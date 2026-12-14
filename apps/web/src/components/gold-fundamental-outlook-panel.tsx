"use client";
import {useCallback,useEffect,useState} from "react";
import type {UsMacroCalendar} from "@/lib/us-macro-high-impact";
import {
  assessOfficialGoldFundamental,type GoldFundamentalEvidence,
} from "@/lib/gold-fundamental-evidence";

type ApiResponse={ok:boolean;data?:GoldFundamentalEvidence;tradeReady?:false};
const label=(n:number|null,unit:string)=>
  n===null?"—":(n>0?"+":"")+n.toLocaleString("id-ID",{
    maximumFractionDigits:2})+unit;
const fmtDate=(s:string)=>s?new Date(s+"T00:00:00Z").toLocaleDateString("id-ID",{
  day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}):"—";
export function GoldFundamentalOutlookPanel({
  calendar,nowMs,
}:{calendar:UsMacroCalendar|null;nowMs:number;}){
  const [evidence,setEvidence]=useState<GoldFundamentalEvidence|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  // Macro research must work even without local MT5 consent.
  const [localClock,setLocalClock]=useState(0);
  useEffect(()=>{
    const update=()=>setLocalClock(Date.now());
    const start=window.setTimeout(update,0);
    const timer=window.setInterval(update,15_000);
    return ()=>{window.clearTimeout(start);window.clearInterval(timer);};
  },[]);
  const load=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    setLoading(true);
    try{
      const res=await fetch("/api/macro/gold-fundamental",{
        credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},signal:AbortSignal.timeout(11000),
      });
      const json=await res.json() as ApiResponse;
      if(!res.ok||!json.ok||!json.data||
         json.data.version!=="GOLD_OFFICIAL_MACRO_EVIDENCE_V1"||
         json.data.tradeReady!==false||
         json.data.forecastActualAvailable!==false||
         json.data.liveMarketFeed!==false||json.tradeReady!==false)
        throw Error("Sumber fundamental belum terverifikasi");
      setEvidence(json.data);setError("");
    }catch{
      setEvidence(null);
      setError("Data Treasury/ECB/Fed belum berhasil diperiksa.");
    }finally{setLoading(false);}
  },[]);
  useEffect(()=>{
    const timer=window.setTimeout(()=>{void load();},0);
    const interval=window.setInterval(()=>{void load();},10*60_000);
    const onVisibility=()=>{if(document.visibilityState==="visible")void load();};
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{
      window.clearTimeout(timer);window.clearInterval(interval);
      document.removeEventListener("visibilitychange",onVisibility);
    };
  },[load]);
  const result=assessOfficialGoldFundamental(evidence,calendar,
    new Date(nowMs>0?nowMs:localClock));
  const color=result.bias==="BUY"?"text-emerald-300":
    result.bias==="SELL"?"text-rose-300":"text-amber-200";
  const ev=result.event;
  return <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/[.025] p-4"
    aria-label="Analisis fundamental otomatis pra-news XAUUSD">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs font-bold tracking-wide text-cyan-200">
          ANALISIS FUNDAMENTAL OTOMATIS · XAUUSDc
        </p>
        <p className="mt-1 text-xs text-slate-400">
          {ev?ev.kind+" · "+(ev.allDayEastern?"tanggal FOMC":
            new Date(ev.atUTC).toLocaleString("id-ID",{
              timeZone:"Asia/Makassar",day:"numeric",month:"short",
              hour:"2-digit",minute:"2-digit",
            })+" WITA"):"Menunggu jadwal resmi"}
        </p>
      </div>
      <button type="button" onClick={()=>void load()} disabled={loading}
        className="work-button-secondary text-xs">
        {loading?"Menganalisis…":"Analisis news sekarang"}
      </button>
    </div>
    <p className="mt-3 text-xs font-semibold text-slate-400">
      FINAL FUNDAMENTAL BIAS · PRA-NEWS
    </p>
    <p className={"mt-1 text-3xl font-bold "+color} role="status">
      {result.bias==="WAIT"?"WAIT":result.bias+" BIAS"}
    </p>
    <p className="mt-2 text-xs leading-5 text-slate-300">{result.reason}</p>
    <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-slate-400">Yield Treasury 2Y</p>
        <p className="mt-1 font-semibold text-white">
          {label(result.signals.yield2yBps," bp")}
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-slate-400">Yield Treasury 10Y</p>
        <p className="mt-1 font-semibold text-white">
          {label(result.signals.yield10yBps," bp")}
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-slate-400">EUR/USD · proksi USD</p>
        <p className="mt-1 font-semibold text-white">
          {label(result.signals.eurUsdPct,"%")}
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-slate-400">Keyakinan</p>
        <p className="mt-1 font-semibold text-white">
          {result.confidence==="LOW_MODERATE"?"Rendah–moderat":
            result.confidence==="LOW"?"Rendah":"Belum dapat dinilai"}
        </p>
      </div>
    </div>
    <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-400">
      <span>Entry: <strong className="text-amber-200">WAIT</strong></span>
      {result.newsBlackout&&<span className="text-amber-200">
        BLACKOUT NEWS · jangan entry
      </span>}
      <span>Data resmi harian, bukan harga intraday atau forecast PPI/CPI.</span>
      {evidence&&<span>Dicek:{" "}
        {new Date(evidence.checkedAtUTC).toLocaleTimeString("id-ID",{
          timeZone:"Asia/Makassar",hour:"2-digit",minute:"2-digit",
        })} WITA</span>}
    </div>
    <details className="mt-3 border-t border-white/10 pt-3">
      <summary className="cursor-pointer text-xs font-semibold text-cyan-200">
        Bukti dan sumber analisis (opsional)
      </summary>
      <div className="mt-3 space-y-2 text-xs leading-5 text-slate-300">
        <p>Perubahan dua sesi harian (bukan news surprise): Treasury 2Y{" "}
          {label(result.signals.yield2yBps," basis poin")}, 10Y{" "}
          {label(result.signals.yield10yBps," basis poin")}, real yield 10Y{" "}
          {label(result.signals.real10yBps," basis poin")}.
          EUR/USD {label(result.signals.eurUsdPct,"%")}; jika EUR/USD turun,
          itu hanya proksi dolar menguat, bukan indeks DXY aktual.</p>
        {evidence?.nominal&&<p>Tanggal Treasury:{" "}
          {fmtDate(evidence.nominal.previousDate)} →{" "}
          {fmtDate(evidence.nominal.latestDate)}.</p>}
        {evidence?.eurusd&&<p>Tanggal ECB:{" "}
          {fmtDate(evidence.eurusd.previousDate)} →{" "}
          {fmtDate(evidence.eurusd.latestDate)}.</p>}
        {(evidence?.fedHeadlines?.length??0)>0?(
          <div className="space-y-2">
            <p className="font-semibold text-slate-100">
              Rilis resmi Federal Reserve (untuk konteks, tidak dinilai hawkish/dovish otomatis)
            </p>
            {evidence?.fedHeadlines?.map(item=>
              <a key={item.url} href={item.url} target="_blank"
                rel="noopener noreferrer"
                className="block text-cyan-200 underline underline-offset-2">
                {item.title} · {fmtDate(item.publishedAt.slice(0,10))}
              </a>)}
          </div>
        ):<p>Rilis Fed terbaru belum dapat diverifikasi dari RSS.</p>}
        <div className="flex flex-wrap gap-3 text-cyan-200">
          <a href="https://home.treasury.gov/treasury-daily-interest-rate-xml-feed"
            target="_blank" rel="noopener noreferrer">Treasury resmi</a>
          <a href="https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html"
            target="_blank" rel="noopener noreferrer">ECB resmi</a>
          <a href="https://www.federalreserve.gov/feeds/feeds.htm"
            target="_blank" rel="noopener noreferrer">Federal Reserve resmi</a>
        </div>
        <p>Mesin ini tidak memperoleh konsensus maupun aktual real-time,
          tidak memprediksi hasil rilis, dan tidak menetapkan keyakinan statistik.
          Daily yield/USD hanyalah konteks fundamental sebelum news.
          Bias adalah penelitian, bukan izin menempatkan order.</p>
      </div>
    </details>
    {error&&<p className="mt-2 text-xs text-amber-200">{error}</p>}
  </div>;
}
