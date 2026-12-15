"use client";
import {useCallback,useEffect,useState} from "react";
import {Activity,BellRing,RefreshCw,ShieldCheck,TriangleAlert} from "lucide-react";

type Category="GOLD_LEVEL"|"GOLD_MOMENTUM"|"US_NEWS";
type AlertItem={
  id:string;category:Category;title:string;status:string;
  event_at:string;queued_at:string|null;sent_at:string|null;
  attempts:number;source:string;detail:string;
};
type Job={name:string;status:string;lastStartedAt:string|null};
type Report={
  generatedAt:string;privacy:"OWNER_ONLY_NO_SECRETS";
  deliverySemantics:string;items:AlertItem[];
  summary:{total:number;sent:number;processing:number;attention:number;armed:number};
  spot:{observedAt:string;receivedAt:string;priceUsdOz:number|string;
    ageMinutes:number;fresh:boolean}|null;
  telegram:{enabled:boolean;momentumEnabled:boolean};
  jobs:Job[];
};
type Response={ok:boolean;version:"CLOUD_ALERT_AUDIT_V1";report:Report;
  tradeReady:false;automaticOrders:false;brokerPrices:false};
const displayTime=(stamp:string|null)=>{
  if(!stamp)return "—";
  const t=Date.parse(stamp);
  return Number.isFinite(t)?new Date(t).toLocaleString("id-ID",{
    timeZone:"Asia/Makassar",day:"numeric",month:"short",
    hour:"2-digit",minute:"2-digit"} )+" WITA":"—";
};
const labels:Record<Category,string>={
  GOLD_LEVEL:"Level Gold",
  GOLD_MOMENTUM:"Momentum Gold",
  US_NEWS:"News AS",
};
const states:Record<string,{label:string;className:string}>={
  SENT:{label:"Diterima API Telegram",className:"text-emerald-200"},
  PENDING:{label:"Dalam antrean",className:"text-amber-200"},
  INFLIGHT:{label:"Sedang dikirim",className:"text-amber-200"},
  RETRY:{label:"Percobaan ulang",className:"text-amber-200"},
  FAILED:{label:"Pengiriman gagal",className:"text-rose-200"},
  EXPIRED:{label:"Pengingat kedaluwarsa",className:"text-rose-200"},
  TRIGGERED_NOT_QUEUED:{label:"Terpicu, tanpa antrean",className:"text-rose-200"},
  TRIGGERED:{label:"Terpicu",className:"text-amber-200"},
  ARMED:{label:"Terjadwal",className:"text-sky-200"},
  ACTIVE:{label:"Menunggu harga",className:"text-sky-200"},
  CANCELLED:{label:"Dibatalkan",className:"text-slate-400"},
};
type Filter="ALL"|Category;
export function CloudNotificationAuditPanel(){
  const [report,setReport]=useState<Report|null>(null);
  const [filter,setFilter]=useState<Filter>("ALL");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    if(document.visibilityState!=="visible")return;
    setLoading(true);
    try{
      const res=await fetch("/api/cloud/notifications/history",{
        cache:"no-store",credentials:"same-origin",
        headers:{Accept:"application/json"},signal:AbortSignal.timeout(10_000),
      });
      const data=await res.json() as Partial<Response>;
      if(!res.ok||data.ok!==true||data.version!=="CLOUD_ALERT_AUDIT_V1"||
         data.tradeReady!==false||data.automaticOrders!==false||
         data.brokerPrices!==false||!data.report||
         !Array.isArray(data.report.items)||!Array.isArray(data.report.jobs)||
         data.report.privacy!=="OWNER_ONLY_NO_SECRETS")
        throw Error("Laporan tidak terverifikasi.");
      setReport(data.report);setError("");
    }catch{
      setReport(null);
      setError("Audit cloud gagal diperbarui. Status pengiriman tidak dapat dipercaya saat ini.");
    }finally{setLoading(false);}
  },[]);
  useEffect(()=>{
    const initial=window.setTimeout(()=>void load(),0);
    const timer=window.setInterval(()=>void load(),60_000);
    document.addEventListener("visibilitychange",load);
    return ()=>{
      window.clearTimeout(initial);window.clearInterval(timer);
      document.removeEventListener("visibilitychange",load);
    };
  },[load]);
  const results=(report?.items??[]).filter(v=>filter==="ALL"||v.category===filter);
  const unhealthy=(report?.jobs??[]).filter(j=>
    j.status!=="succeeded"||!j.lastStartedAt||
    Date.now()-Date.parse(j.lastStartedAt)>5*60_000);
  return <section className="rounded-2xl border border-[#34433d] bg-[#1b2424] p-5"
    aria-label="Pusat audit notifikasi cloud">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-[#e8efe9]">
          <BellRing size={17}/> Riwayat & kesehatan notifikasi
        </h2>
        <p className="mt-2 text-xs leading-5 text-[#bdcbbf]">
          Audit milik akun ini: alarm Gold, riset momentum, pengingat news dan
          respons Telegram. Tanpa menampilkan token, Chat ID atau isi pesan pribadi.
        </p>
      </div>
      <button type="button" disabled={loading} onClick={()=>void load()}
        className="work-button-secondary text-xs" aria-label="Perbarui audit notifikasi">
        <RefreshCw size={14} className={loading?"animate-spin":""}/>
        {loading?"Memeriksa…":"Perbarui"}
      </button>
    </div>
    {error&&<p role="alert" className="mt-3 rounded-lg border border-rose-400/30 p-3 text-xs text-rose-200">{error}</p>}
    {report&&<>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([
          ["Diakui Telegram",report.summary.sent,"text-emerald-200"],
          ["Diproses",report.summary.processing,"text-amber-200"],
          ["Perlu diperiksa",report.summary.attention,"text-rose-200"],
          ["Masih aktif",report.summary.armed,"text-sky-200"],
        ] as const).map(([name,count,color])=>
          <div key={name} className="rounded-lg border border-white/10 p-3">
            <p className="text-[11px] text-slate-300">{name}</p>
            <p className={"mt-1 text-xl font-bold tabular-nums "+color}>{count}</p>
          </div>)}
      </div>
      <div className="mt-3 rounded-lg border border-white/10 p-3 text-xs leading-5 text-slate-300">
        <div className="flex items-center gap-2 font-semibold text-slate-100">
          {unhealthy.length>0||!report.spot?.fresh?
            <TriangleAlert size={15} className="text-amber-200"/>:
            <Activity size={15} className="text-emerald-200"/>}
          Kesehatan cloud
        </div>
        <p className="mt-1">
          Harga spot terakhir: {report.spot?
            "$"+Number(report.spot.priceUsdOz).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+
            " · "+displayTime(report.spot.observedAt):
            "sumber tidak tersedia"}
          {" · "}{report.spot?.fresh?"Sampel segar":"Sampel lama/tidak tersedia"}
        </p>
        <p className="mt-1">
          Jadwal cron: {report.jobs.length>0?
            report.jobs.map(j=>
              j.name.includes("momentum")?"Momentum "+(j.status==="succeeded"?"OK":"PERIKSA"):
              j.name.includes("macro")?"News "+(j.status==="succeeded"?"OK":"PERIKSA"):
              "Level Gold "+(j.status==="succeeded"?"OK":"PERIKSA")
            ).join(" · "):"belum dapat diperiksa"}
        </p>
        {unhealthy.length>0&&<p className="mt-1 text-amber-200">
          Ada jadwal yang gagal, belum pernah dieksekusi, atau tidak diperbarui dalam 5 menit.
        </p>}
        <p className="mt-1">Telegram: {report.telegram.enabled?"Aktif":"Nonaktif"} ·
          Momentum: {report.telegram.momentumEnabled?"Diizinkan":"Tidak diizinkan"}.</p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="Filter riwayat notifikasi">
        {([
          ["ALL","Semua"],["GOLD_LEVEL","Gold"],
          ["GOLD_MOMENTUM","Momentum"],["US_NEWS","News"],
        ] as const).map(([key,name])=>
          <button type="button" key={key} onClick={()=>setFilter(key)}
            aria-pressed={filter===key}
            className={"rounded-lg border px-3 py-1.5 text-xs "+
              (filter===key?"border-cyan-200/60 bg-cyan-200/10 text-cyan-100":
                "border-white/10 text-slate-300")}>{name}</button>)}
      </div>
      <div className="mt-3 max-h-[490px] space-y-2 overflow-y-auto" role="list">
        {results.length===0&&<p className="rounded-lg border border-white/10 p-3 text-xs text-slate-300">
          Belum ada catatan pada kategori ini dalam riwayat terbaru.
        </p>}
        {results.map(item=>{
          const info=states[item.status]??{label:"Belum dikonfirmasi",className:"text-amber-200"};
          return <article role="listitem" key={item.id}
            className="rounded-lg border border-white/10 bg-white/[.02] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-100">
                {labels[item.category]??"Notifikasi"} · {item.title}
              </p>
              <span className={"text-xs font-semibold "+info.className}>{info.label}</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {displayTime(item.event_at)} · {item.source}
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-300">{item.detail}</p>
            {item.status==="SENT"&&item.sent_at&&<p className="mt-1 text-[11px] text-emerald-200">
              API Telegram menerima: {displayTime(item.sent_at)}
            </p>}
          </article>;
        })}
      </div>
      <div className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-slate-400">
        <ShieldCheck size={15} className="mt-0.5 shrink-0"/>
        <span>
          SENT berarti Telegram API merespons HTTP 200 dan ok=true;
          bukan bukti pesan telah dibaca. Riwayat terbatas pada data yang
          masih tersimpan, maksimum 40 catatan terbaru dalam 30 hari.
          Pengiriman tidak sama dengan sinyal BUY/SELL atau eksekusi MT5.
          Terakhir diminta: {displayTime(report.generatedAt)}.
        </span>
      </div>
    </>}
  </section>;
}
