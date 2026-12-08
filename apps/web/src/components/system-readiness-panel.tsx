"use client";

import Link from "next/link";
import {useCallback, useEffect, useState} from "react";
import {
  Activity, BarChart3, CheckCircle2, CircleAlert, Clock3, RefreshCw,
  ShieldCheck, WifiOff,
} from "lucide-react";
import {
  HFM_MT5_LOCAL_URL, inspectHfmMt5Snapshot,
} from "@/lib/hfm-mt5-bridge";
import {
  HFM_RESEARCH_LOCAL_URL, inspectHfmResearch,
} from "@/lib/hfm-v2-research";
import {
  INTRADAY_OBSERVER_URL, inspectIntradayBackground,
} from "@/lib/hfm-intraday-observer";

type Observation={
  observedAt:number;quoteReady:boolean;researchReady:boolean;
  backgroundReady:boolean;candidateCount:number|null;scannedCount:number|null;
  issues:string[];
};
const phases=[
  {date:"8 Des",name:"Fondasi & observer M5",state:"KODE TERSEDIA · QC WINDOWS MENUNGGU",
    detail:"Auto Launcher, bridge HFM, observer background, jurnal hash-chain, QA sintetis."},
  {date:"9 Des",name:"Evaluasi kualitas kandidat XAUUSD",state:"DIRENCANAKAN",
    detail:"Analisis hasil prospektif, sebaran alasan WAIT, spread dan risiko/slippage."},
  {date:"10 Des",name:"BEI screener & fundamental",state:"DIRENCANAKAN",
    detail:"Filter harga >Rp50, likuiditas, EOD freshness, fundamental berbasis sumber dan batas kredit."},
  {date:"11 Des",name:"Integrasi rekomendasi & penjelasan",state:"DIRENCANAKAN",
    detail:"Konsistensi BUY/SELL/WAIT, batas kelayakan, alasan dan ketidakpastian."},
  {date:"12 Des",name:"Watchlist, jurnal & UX terpadu",state:"DIRENCANAKAN",
    detail:"Alur pengguna, data persisten akun, navigasi, error handling dan aksesibilitas."},
  {date:"13 Des",name:"Security, regression & recovery",state:"DIRENCANAKAN",
    detail:"RLS lintas akun, invalid data, kegagalan koneksi, reconnect dan STOP/START."},
  {date:"14–15 Des",name:"Release candidate & penandatanganan QC",state:"DIRENCANAKAN",
    detail:"Uji Windows end-to-end, rollback, dokumentasi, dan keputusan rilis berdasarkan hasil."},
] as const;

async function localGet(url:string):Promise<unknown> {
  const response=await fetch(url,{
    method:"GET",credentials:"omit",mode:"cors",cache:"no-store",
    headers:{Accept:"application/json"},
    signal:AbortSignal.timeout(6000),
  });
  if(!response.ok)throw Error("Local service HTTP "+response.status);
  return response.json();
}
function StatusCard({title,pass,info}:{title:string;pass:boolean;info:string}) {
  return <article className={"rounded-xl border p-4 "+
    (pass?"border-cyan-400/25":"border-amber-400/25")}>
    <div className="flex items-center gap-2">
      {pass?<CheckCircle2 size={16} className="text-cyan-300"/>:
        <CircleAlert size={16} className="text-amber-300"/>}
      <h3 className="text-sm font-semibold text-white">{title}</h3>
    </div>
    <p className={"mt-3 text-base font-semibold "+(pass?"text-cyan-100":"text-amber-100")}>
      {pass?"TERVERIFIKASI LOKAL":"BUTUH PEMERIKSAAN"}
    </p>
    <p className="mt-2 text-xs leading-6 text-slate-400">{info}</p>
  </article>;
}
export function SystemReadinessPanel({eodConfigured}:{eodConfigured:boolean}) {
  const [observation,setObservation]=useState<Observation|null>(null);
  const [loading,setLoading]=useState(false);
  const [clock,setClock]=useState(0);
  const check=useCallback(async()=>{
    setLoading(true);
    try{
      const batch=await Promise.allSettled([
        localGet(HFM_MT5_LOCAL_URL),
        localGet(HFM_RESEARCH_LOCAL_URL),
        localGet(INTRADAY_OBSERVER_URL),
      ]);
      const now=new Date();
      const issues:string[]=[];
      const quote=batch[0].status==="fulfilled"
        ?inspectHfmMt5Snapshot(batch[0].value,now):null;
      const quoteReady=quote?.dataReady===true;
      if(!quoteReady)issues.push("HFM: "+(quote?.blockers[0]??"Bridge belum tersedia."));
      const research=batch[1].status==="fulfilled"
        ?inspectHfmResearch(batch[1].value):null;
      const researchReady=research!==null;
      if(!researchReady)issues.push("V2-A: jurnal/bridge belum terverifikasi.");
      const observed=batch[2].status==="fulfilled"
        ?inspectIntradayBackground(batch[2].value,now):null;
      const backgroundReady=observed?.data?.dataReady===true;
      if(!backgroundReady)issues.push("Observer M5: "+
        (observed?.reason??observed?.data?.sourceReason??"Belum tersambung."));
      setObservation({
        observedAt:now.getTime(),quoteReady,researchReady,backgroundReady,
        candidateCount:observed?.data?.candidatesToday??null,
        scannedCount:observed?.data?.scannedM5Bars??null,issues,
      });
    }catch{
      setObservation(null);
    }finally{setLoading(false);}
  },[]);
  useEffect(()=>{
    const t=window.setTimeout(()=>{void check();},0);
    const interval=window.setInterval(()=>{
      if(document.visibilityState==="visible")void check();
    },20000);
    const clockTimer=window.setInterval(()=>setClock(Date.now()),5000);
    return ()=>{
      window.clearTimeout(t);window.clearInterval(interval);window.clearInterval(clockTimer);
    };
  },[check]);
  const age=(clock||Date.now())-(observation?.observedAt??0);
  const fresh=observation!==null&&age>=0&&age<45000;
  return <div className="space-y-5">
    <section className="work-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Activity size={18} className="text-cyan-300"/>
            Pemeriksaan komponen lokal
          </h2>
          <p className="mt-2 text-xs leading-6 text-slate-400">
            Hasil hanya berdasarkan sumber terbaca saat pemeriksaan.
            PASS jaringan bukan bukti performa strategi atau hasil trading.
          </p>
        </div>
        <button className="work-button" type="button" disabled={loading}
          onClick={()=>void check()}>
          <RefreshCw size={15} className={loading?"animate-spin":""}/>
          {loading?"Memeriksa…":"Uji ulang"}
        </button>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <StatusCard title="Bridge HFM · harga broker"
          pass={fresh&&observation!.quoteReady}
          info="Verifikasi identitas XAUUSDc, usia tick, spesifikasi dan M5/M15/H1/H4."/>
        <StatusCard title="V2-A · jurnal dan simulator"
          pass={fresh&&observation!.researchReady}
          info="Pemeriksaan skema read-only ledger; posisi paper adalah simulasi, bukan broker fill."/>
        <StatusCard title="Pemindai M5 background"
          pass={fresh&&observation!.backgroundReady}
          info={"Observer localhost, sumber valid, catatan hari ini: "+
            (fresh&&observation?.scannedCount!==null?observation?.scannedCount:"—")+
            " M5 / "+(fresh&&observation?.candidateCount!==null
              ?observation?.candidateCount:"—")+" kandidat."}/>
        <StatusCard title="BEI · EODHD konfigurasi"
          pass={eodConfigured}
          info={eodConfigured
            ?"Token EODHD terkonfigurasi pada server. Ketersediaan data/hari bursa/fundamental tetap harus dicek melalui pencarian BEI."
            :"EODHD_API_TOKEN belum terdeteksi di konfigurasi lingkungan server ini."}/>
      </div>
      {fresh&&observation&&observation.issues.length>0&&
        <div role="status" className="mt-4 rounded-lg border border-amber-400/20 p-3 text-xs text-amber-100">
          <p className="font-semibold">Kendala saat pemeriksaan:</p>
          {observation.issues.slice(0,3).map(issue=>
            <p key={issue} className="mt-1">{issue}</p>)}
        </div>}
      {!fresh&&<p role="status" className="mt-4 flex items-center gap-2 text-xs text-amber-100">
        <WifiOff size={14}/> Pemeriksaan lokal belum tersedia atau heartbeat tampilan terlalu lama.
      </p>}
      <p className="mt-4 text-xs text-slate-500">
        Status dibaca dari browser pada komputer yang menjalankan aplikasi.
        Tidak ada data akun, token API, atau order broker yang dikirim oleh panel ini.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/workspace/gold" className="work-button-secondary">
          <Activity size={14}/> Dashboard Gold
        </Link>
        <Link href="/workspace/stock" className="work-button-secondary">
          <BarChart3 size={14}/> Screener Saham BEI
        </Link>
        <Link href="/workspace/watchlist" className="work-button-secondary">Watchlist</Link>
        <Link href="/workspace/history" className="work-button-secondary">Jurnal</Link>
      </div>
    </section>
    <section className="work-card p-5">
      <div className="flex items-start gap-2">
        <Clock3 size={18} className="mt-1 shrink-0 text-cyan-300"/>
        <div>
          <h2 className="text-lg font-semibold text-white">
            Jadwal kandidat rilis · 8–15 Desember 2026
          </h2>
          <p className="mt-2 text-xs leading-6 text-slate-400">
            Ini target pekerjaan, bukan proses background otomatis. Item
            baru dinyatakan PASS setelah pengujian dan QC nyata tercatat.
          </p>
        </div>
      </div>
      <div className="mt-5 space-y-3">
        {phases.map(phase=><article key={phase.date}
          className="grid gap-2 rounded-lg border border-white/10 p-3 md:grid-cols-[90px_1fr]">
          <p className="text-xs font-bold text-cyan-200">{phase.date}</p>
          <div>
            <p className="font-semibold text-slate-100">{phase.name}</p>
            <p className="mt-1 text-[11px] text-amber-200">{phase.state}</p>
            <p className="mt-1 text-xs leading-5 text-slate-400">{phase.detail}</p>
          </div>
        </article>)}
      </div>
    </section>
    <section className="work-card border-amber-400/20 p-5">
      <p className="flex items-center gap-2 font-semibold text-amber-100">
        <ShieldCheck size={17}/> Batas rilis
      </p>
      <p className="mt-2 text-xs leading-6 text-slate-300">
        Release candidate aplikasi tidak sama dengan persetujuan entry uang
        sungguhan. Sampai terdapat validasi forward, biaya, drawdown,
        keamanan dan QC yang memadai, rekomendasi XAUUSD tetap
        eksperimental / NOT READY FOR LIVE. Target 10 adalah jumlah
        kandidat yang ingin diobservasi, bukan transaksi yang diwajibkan.
      </p>
    </section>
  </div>;
}
