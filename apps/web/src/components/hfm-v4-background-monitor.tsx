"use client";

import {useCallback,useEffect,useState} from "react";

const URL="http://127.0.0.1:8766";
type MonitorStatus={
  version:"HFM_V4_BACKGROUND_MONITOR_V1";
  running:boolean;enabled:boolean;
  bridgeStatus:"LIVE"|"WAIT";
  lastReason:string;
  mode:"LOCAL_PAPER_NO_BROKER_ORDERS";
};

export function HfmV4BackgroundMonitor(){
  const [status,setStatus]=useState<MonitorStatus|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const refresh=useCallback(async()=>{
    try{
      const response=await fetch(URL+"/v1/status",{
        method:"GET",mode:"cors",credentials:"omit",cache:"no-store",
        signal:AbortSignal.timeout(2500),
      });
      const raw:unknown=await response.json();
      if(!response.ok||!raw||typeof raw!=="object")throw Error("Tidak tersedia");
      const data=raw as Record<string,unknown>;
      if(data.version!=="HFM_V4_BACKGROUND_MONITOR_V1"||
        typeof data.enabled!=="boolean"||
        (data.bridgeStatus!=="LIVE"&&data.bridgeStatus!=="WAIT")||
        data.mode!=="LOCAL_PAPER_NO_BROKER_ORDERS")
        throw Error("Respons tidak sesuai.");
      setStatus(data as MonitorStatus);
    }catch{setStatus(null);}
  },[]);
  useEffect(()=>{
    const id=window.setTimeout(()=>{void refresh();},0);
    const timer=window.setInterval(()=>{void refresh();},15000);
    return ()=>{window.clearTimeout(id);window.clearInterval(timer);};
  },[refresh]);
  const toggle=async()=>{
    if(!status||busy)return;
    setBusy(true);setMessage("");
    try{
      const response=await fetch(URL+"/v1/settings",{
        method:"POST",mode:"cors",credentials:"omit",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({enabled:!status.enabled}),
        signal:AbortSignal.timeout(3000),
      });
      if(!response.ok)throw Error("Pengaturan tidak tersimpan.");
      await refresh();
      setMessage(status.enabled
        ?"Pemantauan saat browser ditutup sudah dimatikan."
        :"Pemantauan desktop aktif selama MT5 Bridge berjalan. Hanya PAPER.");
    }catch{
      setMessage("Monitor belum bisa dihubungi. Jalankan ulang ikon Market Intelligence AI V4.");
    }finally{setBusy(false);}
  };
  return (
    <details className="mt-3 rounded-lg border border-white/10 px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium text-slate-200">
        Pantau Gold saat browser ditutup
      </summary>
      <p className="mt-3 text-xs leading-5 text-slate-400">
        Pemantau lokal berjalan di Windows bersama MT5 Bridge, menggunakan
        strategi paper V4 yang sama. Jika ada sinyal baru, Windows dapat
        memberi notifikasi walaupun tab Chrome ditutup.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {status?(
          <>
            <span className={"text-xs font-semibold "+
              (status.enabled?"text-emerald-200":"text-slate-400")}>
              {status.enabled?"Aktif":"Nonaktif"}
              {" · HFM "+status.bridgeStatus}
            </span>
            <button type="button" className="work-button-secondary"
              disabled={busy} onClick={()=>{void toggle();}}>
              {status.enabled?"Matikan pantauan latar belakang":
                "Aktifkan pantauan latar belakang"}
            </button>
          </>
        ):(
          <p className="text-xs text-amber-200">
            Monitor belum tersedia. Pastikan memakai launcher Desktop V4 terbaru,
            Node.js 22, dan MT5 Bridge hidup.
          </p>
        )}
      </div>
      {message&&<p role="status" className="mt-2 text-xs text-slate-300">
        {message}
      </p>}
      <p className="mt-3 text-xs leading-5 text-slate-400">
        Fitur ini untuk satu komputer dan tidak mencatat transaksi broker atau
        mengubah jurnal akun. Laptop dan MT5 Bridge harus tetap menyala.
        Notifikasi Windows dapat diblokir oleh pengaturan sistem.
        Tidak ada notifikasi ketika komputer dimatikan.
      </p>
    </details>
  );
}
