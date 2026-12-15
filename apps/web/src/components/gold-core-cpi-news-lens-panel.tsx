"use client";
import {useCallback,useEffect,useState} from "react";
import {RefreshCw} from "lucide-react";
import type {CpiLens} from "@/lib/gold-core-cpi-lens";
import {GoldHighImpactNewsAnalyzerPanel} from "@/components/gold-high-impact-news-analyzer-panel";
const format=(n:number|null)=>n===null?"—":n.toLocaleString("id-ID",{minimumFractionDigits:1,maximumFractionDigits:3})+"%";
const time=(s:string)=>new Date(s).toLocaleString("id-ID",{timeZone:"Asia/Makassar",
  day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+" WITA";
const clock=(ms:number)=>{
  if(ms<=0)return "RILIS TERLEWAT";
  const secs=Math.ceil(ms/1000);
  return [Math.floor(secs/3600),Math.floor(secs%3600/60),secs%60]
    .map(n=>String(n).padStart(2,"0")).join(":");
};
function parseValue(raw:string):number|null{
  if(!/^-?\d+(?:\.\d{1,3})?$/.test(raw.trim()))return null;
  const n=Number(raw);return Number.isFinite(n)&&n>=-20&&n<=40?n:null;
}
const labels:Record<string,string>={
  PPI_MOM:"PPI m/m",CORE_PCE_MOM:"Core PCE m/m",CPI_YOY:"CPI y/y",
};
function LegacyCoreCpiDetailPanel(){
  const [result,setResult]=useState<CpiLens|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const [now,setNow]=useState(0);
  const [previous,setPrevious]=useState("");
  const [forecast,setForecast]=useState("");
  const [actual,setActual]=useState("");
  const load=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    setLoading(true);
    try{
      const response=await fetch("/api/macro/core-cpi-lens",{
        method:"GET",credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},signal:AbortSignal.timeout(24000),
      });
      const body=await response.json() as {
        ok?:boolean;data?:CpiLens;tradeReady?:boolean;automaticOrders?:boolean;
      };
      if(!response.ok||body.ok!==true||
        body.data?.version!=="GOLD_CORE_CPI_NEWS_LENS_V1"||
        body.data?.tradeReady!==false||body.data.orderAction!=="WAIT"||
        body.data.confidence!==null||body.tradeReady!==false||
        body.automaticOrders!==false)
        throw Error("Sumber Economic Events belum terverifikasi.");
      setResult(body.data);setError("");
    }catch{
      setResult(null);
      setError("Data news tidak dapat diperiksa. Jangan mengasumsikan hasil CPI.");
    }finally{setLoading(false);}
  },[]);
  useEffect(()=>{
    const start=window.setTimeout(()=>{setNow(Date.now());void load();},0);
    const tick=window.setInterval(()=>setNow(Date.now()),1000);
    const poll=window.setInterval(()=>{void load();},60_000);
    const visible=()=>{if(document.visibilityState==="visible"){
      setNow(Date.now());void load();
    }};
    document.addEventListener("visibilitychange",visible);
    return ()=>{window.clearTimeout(start);window.clearInterval(tick);
      window.clearInterval(poll);document.removeEventListener("visibilitychange",visible);};
  },[load]);
  const ev=result?.event??null;
  const at=ev?Date.parse(ev.releaseAtUTC):0;
  const remaining=at&&now?at-now:0;
  const blackout=!!ev&&remaining<=30*60_000&&remaining>=-45*60_000;
  const recent=!!result&&now>0&&now-Date.parse(result.checkedAtUTC)<15*60_000&&
    Date.parse(result.checkedAtUTC)<now+30_000;
  const expectation=result?.context==="DISINFLATION_EXPECTED"
    ?"DOVISH · inflasi diperkirakan turun":
    result?.context==="INFLATION_EXPECTED"
      ?"HAWKISH · inflasi diperkirakan naik":
      result?.context==="NEUTRAL"?"NETRAL · ekspektasi relatif sama":
        "Ekspektasi belum tersedia";
  const display=recent&&result?.officialScheduleMatched&&!blackout&&
    result.phase==="POST_RELEASE"
      ?result.direction==="GOLD_UP_PRESSURE"?"BUY BIAS · INFLASI LEBIH RENDAH":
        result.direction==="GOLD_DOWN_PRESSURE"?"SELL BIAS · INFLASI LEBIH TINGGI":
        result.direction==="NEUTRAL"?"NETRAL":"WAIT"
      :"WAIT";
  const p=parseValue(previous),f=parseValue(forecast),a=parseValue(actual);
  const delta=f!==null&&a!==null?Math.round((a-f)*1000)/1000:null;
  const sim=p===null||f===null?"Isi previous dan forecast":
    delta===null?"Menunggu input actual":delta===0?"NEUTRAL · sama dengan konsensus":
      delta<0?"Potensi Gold naik":"Potensi Gold turun";
  return <section className="rounded-2xl border border-[#36443f] bg-[#1b2325] p-4 sm:p-5"
    aria-label="News Analyzer Core CPI berdasarkan metode video TikTok">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#a5c9b7]">
          NEWS ANALYZER · CORE CPI m/m
        </p>
        <h3 className="mt-1 text-lg font-semibold text-[#eaf0eb]">
          Forecast → Actual → Gold
        </h3>
        <p className="mt-1 text-xs leading-5 text-[#b6c5ba]">
          Metode CPI Surprise dari video, dengan sumber dan validasi jelas.
        </p>
      </div>
      <button type="button" className="work-button-secondary text-xs"
        disabled={loading} onClick={()=>void load()}>
        <RefreshCw size={14} className={loading?"animate-spin":""}/>
        {loading?"Mengecek…":"Perbarui"}
      </button>
    </div>
    <div className="mt-4 flex flex-wrap justify-between gap-3 rounded-xl bg-[#242e2e] p-3">
      <div>
        <p className="text-xs font-semibold text-[#dce7dc]">
          {ev?.title??"Core CPI belum tersedia dari sumber data"}
        </p>
        <p className="mt-1 text-[11px] text-[#b6c6ba]">
          {ev?time(ev.releaseAtUTC):"Jadwal belum terverifikasi"}
          {ev?.period?" · "+ev.period:""}
        </p>
      </div>
      <div className="text-right">
        <p className="text-[11px] text-[#b6c6ba]">Countdown</p>
        <p className="mt-1 font-mono font-semibold text-[#ebddbe]">
          {ev&&now?clock(remaining):"—"}
        </p>
      </div>
    </div>
    <div className="mt-3 grid grid-cols-3 gap-2">
      {[
        {label:"Previous",value:ev?.previous??null},
        {label:"Forecast",value:ev?.estimate??null},
        {label:"Actual",value:now>=at?ev?.actual??null:null},
      ].map(item=><div key={item.label}
        className="rounded-lg border border-[#394540] p-3">
        <p className="text-[11px] text-[#abbbaf]">{item.label}</p>
        <p className="mt-1 text-lg font-semibold tabular-nums text-[#e9eee8]">
          {format(item.value)}
        </p>
      </div>)}
    </div>
    <div className="mt-3 rounded-xl border border-[#485047] p-3">
      <div className="flex flex-wrap justify-between gap-2">
        <span className="text-xs font-semibold text-[#dde8dc]">Bias analisis</span>
        <span className="text-sm font-semibold text-[#e6d0a6]">{display}</span>
      </div>
      <p className="mt-2 text-xs font-medium text-[#c4dbca]">
        Konteks sebelum rilis: {expectation} · bukan probabilitas kemenangan.
      </p>
      <p className="mt-2 text-xs leading-5 text-[#c6d3c9]">
        Actual di bawah forecast → potensi tekanan naik Gold.
        Di atas forecast → potensi turun. Sama → netral.
        Semua tetap memerlukan konfirmasi USD/yield, harga, dan spread.
      </p>
      {(result?.reasons??["Menunggu data forecast dan jadwal yang dapat diperiksa."])
        .slice(0,3).map((reason,i)=><p key={i}
          className="mt-2 text-xs leading-5 text-[#b4c4b7]">
          {reason}
        </p>)}
      {display!=="WAIT"&&result?.deltaActualForecast!==null&&
        result?.deltaActualForecast!==undefined&&
        <p className="mt-1 text-xs text-[#ccd9cd]">
          Actual − forecast: {result.deltaActualForecast.toFixed(3)} poin persentase
          · angka dilaporkan EODHD, belum dicocokkan ke rilis BLS.
        </p>}
    </div>
    <details className="mt-3 border-t border-[#36433d] pt-3">
      <summary className="cursor-pointer text-xs font-semibold text-[#cddfd0]">
        Faktor pendukung: PPI, Core PCE, CPI y/y
      </summary>
      {result?.supports.length?result.supports.map(item=><div key={item.metric}
        className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-[#becfc0]">
        <span>{labels[item.metric]}</span>
        <span>Previous {format(item.previous)} · Forecast {format(item.estimate)}
          {item.actual!==null?" · Actual "+format(item.actual):""}
        </span>
      </div>):<p className="mt-3 text-xs text-[#aebfb3]">
        Data pendukung belum tersedia atau belum cocok periodenya.
      </p>}
    </details>
    <details className="mt-3 border-t border-[#36433d] pt-3">
      <summary className="cursor-pointer text-xs font-semibold text-[#cddfd0]">
        Simulasi manual (bukan data rilis)
      </summary>
      <p className="mt-2 text-xs text-[#b5c4b8]">
        Skenario lokal saja; angka yang Anda ketik tidak dikirim ke server.
      </p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {[
          {label:"Previous",val:previous,set:setPrevious},
          {label:"Forecast",val:forecast,set:setForecast},
          {label:"Actual",val:actual,set:setActual},
        ].map(x=><label key={x.label} className="text-[11px] text-[#bdcabb]">
          {x.label} (%)
          <input type="number" step=".001" inputMode="decimal"
            className="work-input mt-1 w-full" placeholder="—"
            value={x.val} onChange={e=>x.set(e.target.value)}/>
        </label>)}
      </div>
      <p className="mt-2 text-xs font-semibold text-[#e3d3b2]">
        SIMULASI: {sim}
      </p>
    </details>
    <div className="mt-4 space-y-2 text-[11px] leading-5 text-[#b8c8b9]">
      <p>{result?.officialScheduleMatched?
        "Jadwal cocok dengan kalender resmi BLS.":
        "Kalender resmi belum mengonfirmasi waktu rilis dari penyedia."}
        {" "}Sumber angka: {result?.evidence==="PROVIDER_REPORTED"?
          "EODHD (belum verifikasi rilis aktual BLS).":"belum tersedia"}.
      </p>
      {!recent&&result&&<p className="text-[#e7c5a8]">Data sudah lama; bias diblokir.</p>}
      {error&&<p role="alert" className="text-[#e7c5a8]">{error}</p>}
      <p>Keputusan entry: <strong className="text-[#edd0a5]">WAIT</strong>.
        Tidak ada entry otomatis, probabilitas 81% buatan, atau posisi sebelum news.</p>
      <a className="font-semibold text-[#bdddc9] underline"
        href="https://www.bls.gov/schedule/news_release/cpi.htm"
        target="_blank" rel="noopener noreferrer">
        Lihat jadwal/rilis resmi CPI (BLS)
      </a>
    </div>
  </section>;
}

/**
 * Backward-compatible mount point for Gold and mobile workspaces.
 * General high-impact analysis is primary; legacy video-based Core CPI
 * is an explicit optional drill-down and is not fetched until requested.
 */
export function GoldCoreCpiNewsLensPanel(){
  const [showCoreCpi,setShowCoreCpi]=useState(false);
  return <div className="space-y-3">
    <GoldHighImpactNewsAnalyzerPanel/>
    <div className="rounded-xl border border-[#3b4b42] p-3">
      <button type="button" className="text-xs font-semibold text-[#c2dec9]"
        aria-expanded={showCoreCpi}
        onClick={()=>setShowCoreCpi(v=>!v)}>
        {showCoreCpi?"Tutup studi khusus Core CPI m/m":
          "Buka studi khusus Core CPI m/m (opsional)"}
      </button>
      {showCoreCpi&&<div className="mt-3"><LegacyCoreCpiDetailPanel/></div>}
    </div>
  </div>;
}
