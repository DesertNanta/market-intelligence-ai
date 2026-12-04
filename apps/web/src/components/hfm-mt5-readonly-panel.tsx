"use client";

import {useEffect,useState} from "react";
import {ShieldCheck,Wifi} from "lucide-react";
import {
  HFM_MT5_LOCAL_URL,inspectHfmMt5Snapshot,
  type HfmBridgeAssessment,
} from "@/lib/hfm-mt5-bridge";

import {HfmGoldChart} from "@/components/hfm-gold-chart";
import {HfmGoldBacktestPanel} from "@/components/hfm-gold-backtest-panel";
import {HfmV4PaperPanel} from "@/components/hfm-v4-paper-panel";

const CONSENT_KEY="market-intelligence-hfm-mt5-bridge-readonly-v1";
const fmt=(n:number,digits=2)=>n.toLocaleString("en-US",{
  minimumFractionDigits:Math.min(digits,2),
  maximumFractionDigits:Math.min(digits,8),
});
export function HfmMt5ReadOnlyPanel(){
  const [enabled,setEnabled]=useState(false);
  const [assessment,setAssessment]=useState<HfmBridgeAssessment|null>(null);
  const [error,setError]=useState("");
  const [lastPoll,setLastPoll]=useState<string|null>(null);
  const [nowMs,setNowMs]=useState(0);
  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      try{if(localStorage.getItem(CONSENT_KEY)==="yes")setEnabled(true);}
      catch{/* Storage can be disabled; manual connection remains available. */}
    },0);
    return ()=>window.clearTimeout(timer);
  },[]);
  useEffect(()=>{
    if(!enabled)return;
    const clock=window.setInterval(()=>setNowMs(Date.now()),1000);
    const sync=()=>setNowMs(Date.now());
    document.addEventListener("visibilitychange",sync);
    window.addEventListener("focus",sync);
    return ()=>{
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange",sync);
      window.removeEventListener("focus",sync);
    };
  },[enabled]);
  useEffect(()=>{
    if(!enabled)return;
    let alive=true,active=false;
    const refresh=async()=>{
      if(!alive||active||document.visibilityState!=="visible")return;
      active=true;
      try{
        const response=await fetch(HFM_MT5_LOCAL_URL,{
          method:"GET",credentials:"omit",mode:"cors",cache:"no-store",
          headers:{Accept:"application/json"},
          signal:AbortSignal.timeout(4000),
        });
        if(!response.ok)throw Error("Bridge MT5 mengembalikan HTTP "+response.status);
        const payload:unknown=await response.json();
        const result=inspectHfmMt5Snapshot(payload,new Date());
        if(!result.snapshot)throw Error(result.blockers.join(" "));
        if(alive){
          setAssessment(result);
          setError("");
          setLastPoll(new Date().toISOString());
        }
      }catch(cause){
        if(alive){
          setAssessment(null);
          setError(cause instanceof Error?cause.message:"Bridge MT5 tidak dapat diakses.");
        }
      }finally{active=false;}
    };
    void refresh();
    const timer=window.setInterval(()=>{void refresh();},5000);
    const whenVisible=()=>{if(document.visibilityState==="visible")void refresh();};
    document.addEventListener("visibilitychange",whenVisible);
    window.addEventListener("focus",whenVisible);
    return ()=>{
      alive=false;window.clearInterval(timer);
      document.removeEventListener("visibilitychange",whenVisible);
      window.removeEventListener("focus",whenVisible);
    };
  },[enabled]);
  const start=()=>{
    try{localStorage.setItem(CONSENT_KEY,"yes");}catch{/* Optional. */}
    setEnabled(true);
  };
  const stop=()=>{
    try{localStorage.removeItem(CONSENT_KEY);}catch{/* Optional. */}
    setEnabled(false);
    setAssessment(null);
    setError("");
    setLastPoll(null);
  };
  const revalidated=enabled&&nowMs>0
    ?inspectHfmMt5Snapshot(assessment?.snapshot,new Date(nowMs))
    :null;
  const data=revalidated?.snapshot??assessment?.snapshot;
  const ready=revalidated?.dataReady===true;
  // Preserve specific failures (STALE, missing H4, invalid clock) rather than
  // replacing all rejected snapshots with a misleading "not connected" error.
  const sourceMessage=error
    ?"Bridge belum berjalan atau belum bisa diakses browser."
    :data?.status==="CLOCK_MISMATCH"?"Waktu broker sedang diperiksa."
    :data?.status==="STALE"?"Menunggu harga HFM terbaru."
    :revalidated?.blockers[0]??"Menunggu koneksi MT5.";
  return (
    <section className="work-card p-4 sm:p-6" aria-label="Analisis Gold dari HFM">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <ShieldCheck size={20} className="text-cyan-300"/>
            XAUUSDc · HFM
          </h2>
          <p className="mt-1 text-xs text-slate-400">Harga langsung dari MT5 di laptop</p>
        </div>
        {enabled?(
          <span className={"rounded-lg px-3 py-2 text-sm font-semibold "+
            (ready?"bg-emerald-400/10 text-emerald-200":"bg-amber-400/10 text-amber-100")}>
            {ready?"● LIVE":"● MENUNGGU"}
          </span>
        ):(
          <button type="button" className="work-button" onClick={start}>
            <Wifi size={16}/> Hubungkan MT5
          </button>
        )}
      </div>
      {ready&&data?.quote&&data?.specification&&(
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            ["Bid",fmt(data.quote.bid,data.specification.digits)],
            ["Ask",fmt(data.quote.ask,data.specification.digits)],
            ["Spread",fmt(data.quote.spread,data.specification.digits)],
          ].map(([label,value])=>(
            <div key={label} className="rounded-lg bg-slate-900/60 p-3">
              <p className="text-xs text-slate-400">{label}</p>
              <p className="mt-1 text-lg font-semibold text-white sm:text-2xl">{value}</p>
            </div>
          ))}
        </div>
      )}
      {enabled&&!ready&&(
        <p role="status" className="mt-3 rounded-lg border border-amber-400/20 p-3 text-sm text-amber-100">
          {sourceMessage}
        </p>
      )}
      <div className="mt-4">
        <HfmV4PaperPanel snapshot={data??null} nowMs={nowMs}
          bridgeEnabled={enabled}/>
      </div>
      <details className="mt-4 rounded-lg border border-white/10 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-200">
          Grafik & alat analisis lanjutan
        </summary>
        <div className="mt-4 space-y-4">
          {data&&<HfmGoldChart snapshot={data} fresh={ready}/>}
          <HfmGoldBacktestPanel enabled={enabled}/>
        </div>
      </details>
      <details className="mt-3 rounded-lg border border-white/10 px-3 py-2">
        <summary className="cursor-pointer text-sm text-slate-300">Pengaturan & detail koneksi</summary>
        <div className="mt-3 space-y-2 text-xs text-slate-400">
          <p>Status: {data?.status??"Belum terhubung"} ·
            {lastPoll?" diperiksa "+new Date(lastPoll).toLocaleTimeString("id-ID"):" belum diperiksa"}.
          </p>
          <p>Bridge hanya membaca data pasar di komputer ini; tidak menjalankan transaksi.
            Pembaruan berhenti saat browser/MT5/laptop tidak aktif.</p>
          {data?.quote&&(
            <p>Offset waktu broker: {data.quote.clockOffsetHours??"belum terkalibrasi"} jam.
              Sumber waktu: {data.quote.clockBasis??"—"}.</p>
          )}
          {revalidated?.blockers.map((reason,i)=><p key={i}>{reason}</p>)}
          {!enabled?(
            <button type="button" className="work-button" onClick={start}>Hubungkan MT5</button>
          ):(
            <button type="button" className="work-button-secondary" onClick={stop}>
              Nonaktifkan koneksi
            </button>
          )}
        </div>
      </details>
    </section>
  );
}
