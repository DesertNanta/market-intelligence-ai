"use client";
import {useCallback,useEffect,useState} from "react";
import type {CloudIdxDailySnapshot} from "@/lib/cloud-idx-daily-snapshot";

type Payload={ok:boolean;version:string;snapshot:CloudIdxDailySnapshot;
  realTimeQuote:false;tradeReady:false;automaticOrders:false};
const fmt=(n:number)=>"Rp"+n.toLocaleString("id-ID",{
  minimumFractionDigits:0,maximumFractionDigits:2});
const wita=(iso:string)=>new Date(iso).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",dateStyle:"medium",timeStyle:"short"})+" WITA";
export function CloudIdxDailyPanel(){
  const [item,setItem]=useState<CloudIdxDailySnapshot|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const load=useCallback(async()=>{
    setBusy(true);
    try{
      const res=await fetch("/api/cloud/idx/daily",{
        credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},
        signal:AbortSignal.timeout(10000),
      });
      const result=await res.json() as Payload;
      if(!res.ok||!result.ok||result.version!=="IDX_DAILY_CLOUD_V1"||
        !result.snapshot||result.realTimeQuote!==false||
        result.tradeReady!==false||result.automaticOrders!==false)
        throw Error("Data hasil riset cloud belum tersedia.");
      setItem(result.snapshot);setError("");
    }catch{
      setItem(null);setError("Hasil riset BEI tidak dapat dibaca. Jangan memakai snapshot lama.");
    }finally{setBusy(false);}
  },[]);
  useEffect(()=>{
    const task=window.setTimeout(()=>void load(),0);
    const every=window.setInterval(()=>void load(),5*60_000);
    return()=>{window.clearTimeout(task);window.clearInterval(every);};
  },[load]);
  return <section className="rounded-xl border border-[#39574a] bg-[#1d2c27] p-4"
    aria-label="Riset saham BEI harian otomatis di cloud">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-base font-semibold text-[#e9f3e9]">
          Scanner BEI harian · Cloud EODHD
        </h3>
        <p className="mt-1 text-xs leading-5 text-[#b8cabc]">
          Jadwal pemindaian dirancang pukul 21.00 WITA setelah penutupan BEI,
          dan memerlukan aktivasi kredensial server. Maksimal enam saham per
          hari kerja; hasil bukan harga real-time.
        </p>
      </div>
      <button type="button" className="work-button-secondary text-xs"
        onClick={()=>void load()} disabled={busy}>
        {busy?"Memeriksa…":"Perbarui tampilan"}
      </button>
    </div>
    {error&&<p role="alert" className="mt-3 text-sm text-amber-200">{error}</p>}
    {item&&<div className="mt-3 space-y-3">
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-white/10 px-3 py-1 text-[#d8e9de]">
          Status {item.status}
        </span>
        <span className="rounded-full border border-white/10 px-3 py-1 text-[#d8e9de]">
          {item.mode==="CURATED_IDX_SAMPLE"?"Sampel emiten besar terbatas":
            item.mode==="EODHD_SCREENER"?"EODHD Screener":"Belum tersedia"}
        </span>
        <span className="rounded-full border border-white/10 px-3 py-1 text-[#d8e9de]">
          {item.analyzed}/{item.selected} saham diperiksa
        </span>
      </div>
      <p className="text-xs leading-5 text-[#c8d7ca]">{item.explanation}</p>
      {item.generatedAt&&<p className="text-xs text-[#aabdaf]">
        Diperbarui {wita(item.generatedAt)}
      </p>}
      {item.topCandidates.length===0?<p className="rounded-lg border border-amber-200/20 p-3 text-xs leading-5 text-amber-100">
        WAIT — belum ada kandidat BUY yang terbukti lolos filter
        data EOD, teknikal, likuiditas, dan laporan fundamental.
      </p>:<div className="space-y-3">
        {item.topCandidates.map(row=><article key={row.symbol}
          className="rounded-xl border border-white/10 bg-white/[.035] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="text-sm text-white">{row.symbol}.JK</strong>
              <p className="mt-1 text-xs text-[#b7c9b9]">{row.name}</p>
            </div>
            <span className="text-xs text-cyan-100">
              KANDIDAT EOD · {row.score}/100
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {[
              ["Close",fmt(row.close)],["Rencana entry",fmt(row.entry)],
              ["Stop loss",fmt(row.stopLoss)],["Target 1",fmt(row.takeProfit1)],
            ].map(([label,value])=><div key={label}
              className="rounded-md border border-white/10 px-2 py-2">
              <p className="text-[#a6b7a9]">{label}</p>
              <p className="mt-1 font-semibold text-[#e5efe6]">{value}</p>
            </div>)}
          </div>
          <p className="mt-3 text-xs leading-5 text-[#b7c7ba]">
            Penutupan: {row.date} · ROE {row.roePercent?.toFixed(1)??"–"}% ·
            P/E {row.peTrailing?.toFixed(1)??"–"}× ·
            RVOL20 {row.rvol20?.toFixed(2)??"–"}×
          </p>
        </article>)}
      </div>}
      <p className="text-[11px] leading-5 text-[#abbeb0]">
        {item.scope} Semua level merupakan rencana penelitian EOD, tidak
        menjamin transaksi BEI dapat dieksekusi pada harga tersebut.
        Periksa spread, sesi, berita emiten, dan broker secara manual.
      </p>
    </div>}
  </section>;
}
