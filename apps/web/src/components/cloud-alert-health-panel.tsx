"use client";
import {useCallback,useEffect,useState} from "react";

type Health={
  ok:boolean;checkedAt:string;version:"CLOUD_ALERT_HEALTH_V1";
  spot:{status:string;observedAt:string|null;price:number|null;
    ageMinutes:number|null;explanation:string};
  telegram:{status:string;momentumEnabled:boolean;recentSent:number;
    recentPending:number;recentFailed:number;latestDeliveredAt:string|null;
    explanation:string};
  priceWatches:{active:number;triggered:number};
  momentum:{status:string;valid:boolean;sampleCount:number;
    changePct:number|null;explanation:string};
  news:{armed:number;recentSent:number};
  history:{source:string;state:string;queuedAt:string;sentAt:string|null}[];
  tradeReady:false;automaticOrders:false;
};
const wita=(v:string)=>new Date(v).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",day:"numeric",month:"short",
  hour:"2-digit",minute:"2-digit",
})+" WITA";
export function CloudAlertHealthPanel(){
  const [health,setHealth]=useState<Health|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const load=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    setLoading(true);
    try{
      const res=await fetch("/api/cloud/health",{
        credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},
        signal:AbortSignal.timeout(10000),
      });
      const json=await res.json() as Health;
      if(!res.ok||!json.ok||json.version!=="CLOUD_ALERT_HEALTH_V1"||
        !json.spot||!json.telegram||!Array.isArray(json.history)||
        json.tradeReady!==false||json.automaticOrders!==false)
        throw Error("Status server belum bisa diverifikasi.");
      setHealth(json);setError("");
    }catch{
      setHealth(null);setError("Koneksi atau diagnostik cloud gagal. Jangan menganggap alert aktif.");
    }finally{setLoading(false);}
  },[]);
  useEffect(()=>{
    const init=window.setTimeout(()=>void load(),0);
    const interval=window.setInterval(()=>void load(),60_000);
    const visible=()=>{void load();};
    document.addEventListener("visibilitychange",visible);
    return ()=>{window.clearTimeout(init);window.clearInterval(interval);
      document.removeEventListener("visibilitychange",visible);};
  },[load]);
  const healthy=health?.spot.status==="FRESH";
  return <section className="rounded-2xl border border-[#405046] bg-[#1b2424] p-5"
    aria-label="Pusat kesehatan cloud dan riwayat notifikasi Telegram">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="text-[11px] font-semibold tracking-widest text-[#abc9b8]">CLOUD OPERATIONS</p>
        <h2 className="mt-1 text-lg font-semibold text-[#edf3ed]">
          Kesehatan data & pengiriman notifikasi
        </h2>
      </div>
      <button type="button" onClick={()=>void load()} disabled={loading}
        className="work-button-secondary text-xs">
        {loading?"Memeriksa…":"Periksa sekarang"}
      </button>
    </div>
    {error&&<p role="alert" className="mt-3 text-sm text-amber-200">{error}</p>}
    {health&&<div className="mt-4 space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
          <p className="text-[11px] text-[#adbfb1]">Gold API · Data Spot</p>
          <p className={"mt-1 text-sm font-semibold "+(healthy?
            "text-emerald-200":"text-amber-200")}>{health.spot.status}</p>
          <p className="mt-1 text-xs text-[#c8d2c7]">
            {health.spot.ageMinutes===null?"Belum diketahui":
              "Usia sampel "+health.spot.ageMinutes+" menit"}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
          <p className="text-[11px] text-[#adbfb1]">Telegram</p>
          <p className="mt-1 text-sm font-semibold text-[#e8f0e4]">
            {health.telegram.status==="ENABLED"?"DIIZINKAN":"NONAKTIF"}
          </p>
          <p className="mt-1 text-xs text-[#c8d2c7]">
            {health.telegram.recentSent} terkirim · {health.telegram.recentFailed} gagal
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
          <p className="text-[11px] text-[#adbfb1]">Pantauan harga Gold</p>
          <p className="mt-1 text-sm font-semibold text-[#e8f0e4]">
            {health.priceWatches.active} aktif
          </p>
          <p className="mt-1 text-xs text-[#c8d2c7]">
            {health.priceWatches.triggered} terpicu ·
            {" "+health.telegram.recentPending} pesan antre
          </p>
        </div>
      </div>
      <p className="text-xs leading-5 text-[#c9d4c9]">
        {health.spot.explanation} {health.telegram.explanation}
      </p>
      <p className="text-xs leading-5 text-[#c8d4c8]">
        Momentum: <strong>{health.momentum.status}</strong> ·
        Sampel: {health.momentum.sampleCount} ·
        Pengingat news aktif: {health.news.armed}.
        {health.telegram.momentumEnabled?" Notifikasi momentum diizinkan.":
          " Notifikasi momentum belum diaktifkan."}
      </p>
      <div className="rounded-xl border border-white/10 p-3">
        <h3 className="text-sm font-semibold text-[#e5ede6]">
          Riwayat pengiriman Gold
        </h3>
        <p className="mt-1 text-[11px] leading-5 text-[#afbbb1]">
          Status SENT berarti Telegram API mengonfirmasi penerimaan,
          bukan bukti pesan sudah dibaca. Riwayat hanya milik akun login.
        </p>
        {health.history.length===0?
          <p className="mt-3 text-xs text-[#c1cdc3]">
            Belum ada pengiriman terverifikasi untuk akun ini.
          </p>:
          <div className="mt-3 space-y-2">
            {health.history.map((item,index)=><div key={item.source+item.queuedAt+index}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[.03] px-3 py-2 text-xs">
              <span className="text-[#dae5db]">
                {item.source==="GOLD_LEVEL"?"Alarm level":"Riset momentum"}
              </span>
              <span className={item.state==="SENT"?"text-emerald-200":
                item.state==="FAILED"?"text-rose-200":"text-amber-100"}>
                {item.state}
              </span>
              <span className="text-[#b9c8bc]">
                {wita(item.sentAt??item.queuedAt)}
              </span>
            </div>)}
          </div>}
      </div>
      <p className="text-[11px] text-[#abb8ad]">
        Diperiksa: {wita(health.checkedAt)} · Tidak berisi harga broker,
        rekomendasi entry, ataupun eksekusi order.
      </p>
    </div>}
  </section>;
}
