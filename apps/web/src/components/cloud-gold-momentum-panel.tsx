"use client";
import {useCallback,useEffect,useState} from "react";

type Snapshot={
  state:"WAIT"|"WATCH_UP"|"WATCH_DOWN";
  source_observed_at:string|null;last_price:string|null;
  change_pct:string|null;sample_count:number;
  explanation:string;evaluated_at:string;
};
type Reply={ok:boolean;status:string;data?:Snapshot;sourceFresh?:boolean;
  tradeReady:false;automaticOrders:false};
const fmt=(n:string|null)=>n===null?"—":Number(n).toLocaleString("en-US",{
  maximumFractionDigits:2,minimumFractionDigits:2,
});
export function CloudGoldMomentumPanel(){
  const [snap,setSnap]=useState<Snapshot|null>(null);
  const [state,setState]=useState("WAIT");
  const [problem,setProblem]=useState("");
  const load=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    try{
      const response=await fetch("/api/cloud/gold/momentum",{
        credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},
        signal:AbortSignal.timeout(9_000),
      });
      const result=await response.json() as Reply;
      if(!response.ok||!result.ok||!result.data||
        result.tradeReady!==false||result.automaticOrders!==false)
        throw Error("Data momentum belum tersedia.");
      setState(result.sourceFresh?result.status:"WAIT");
      setSnap(result.data);setProblem("");
    }catch{
      setState("WAIT");setSnap(null);
      setProblem("Status penelitian momentum cloud tidak tersedia. Jangan gunakan sinyal lama.");
    }
  },[]);
  useEffect(()=>{
    const initial=window.setTimeout(()=>void load(),0);
    const every=window.setInterval(()=>void load(),60_000);
    document.addEventListener("visibilitychange",load);
    return ()=>{window.clearTimeout(initial);window.clearInterval(every);
      document.removeEventListener("visibilitychange",load);};
  },[load]);
  return <section className="rounded-2xl border border-[#34433d] bg-[#1b2424] p-5"
    aria-label="Status momentum Gold cloud read-only">
    <h2 className="text-base font-semibold text-[#e6efe8]">
      Riset momentum Gold · cloud
    </h2>
    <p className="mt-2 text-xs text-[#b8c8bd]">
      21 sampel Gold API berurutan, SMA5/SMA20 dan perubahan ±0,20%.
      Sistem berjalan di Supabase meskipun laptop dan browser ditutup.
      Bukan candle M15 atau quote XAUUSDc HFM.
    </p>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 p-3">
      <p className="text-xl font-semibold text-[#e6eee5]">{state.replaceAll("_"," ")}</p>
      <p className="text-sm text-[#becdc2]">Spot USD/oz: {fmt(snap?.last_price??null)}</p>
    </div>
    <p className="mt-2 text-xs leading-5 text-[#d5dcca]">
      {problem||snap?.explanation||"Memuat hasil riset cloud…"}
    </p>
    {snap?.source_observed_at&&<p className="mt-1 text-xs text-[#acbaae]">
      Waktu sampel: {new Date(snap.source_observed_at).toLocaleString("id-ID",{
        timeZone:"Asia/Makassar",day:"numeric",month:"short",
        hour:"2-digit",minute:"2-digit"})} WITA ·
      Jumlah sampel: {snap.sample_count}
    </p>}
    <p className="mt-3 text-xs text-amber-200">
      WATCH bukan persetujuan entry. Selalu periksa berita berdampak tinggi, data HFM,
      spread dan risiko secara terpisah. Tidak ada order otomatis.
    </p>
  </section>;
}
