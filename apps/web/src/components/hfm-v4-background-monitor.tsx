"use client";

import {useCallback,useEffect,useState} from "react";

const MONITOR_URL="http://127.0.0.1:8766";
type MonitorStatus={
  version:"HFM_V4_BACKGROUND_MONITOR_V1";
  running:boolean;enabled:boolean;
  bridgeStatus:"LIVE"|"WAIT";
  lastReason:string;
  recordedSignals?:number;
  journalWarning?:string;
  mode:"LOCAL_PAPER_NO_BROKER_ORDERS";
};
type BackgroundPaperEvent={
  id:string;side:"BUY"|"SELL";
  entry:number;stopLoss:number;takeProfit:number;
  observedAt:string;quoteAt:string;candleAt:string;
  source:"HFM_LIVE_PAPER_OBSERVATION";
  lastObservedQuoteAt?:string;
  monitoringGap?:boolean;
  quoteSamples?:number;
  maxSampleGapMs?:number;
  expiredAt?:string;
  levelTouch?:{
    kind:"TP"|"SL";at:string;quotePrice:number;gapDetected:boolean;
  };
};
type BackgroundHistory={
  version:"HFM_V4_BACKGROUND_HISTORY_V1";
  mode:"LOCAL_PAPER_OBSERVATIONS_NOT_TRADES";
  total:number;warning:string;events:BackgroundPaperEvent[];
  observations:{
    signals:number;tpObserved:number;slObserved:number;
    gapAffectedTouches:number;gapAffectedSignals:number;
    expired:number;pending:number;
  };
};
const formatPrice=(value:number)=>value.toLocaleString("id-ID",{
  minimumFractionDigits:2,maximumFractionDigits:2,
});
const formatWita=(value:string)=>new Date(value).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",day:"2-digit",month:"2-digit",
  hour:"2-digit",minute:"2-digit",
});

export function HfmV4BackgroundMonitor(){
  const [status,setStatus]=useState<MonitorStatus|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [history,setHistory]=useState<BackgroundHistory|null>(null);
  const refresh=useCallback(async()=>{
    try{
      const response=await fetch(MONITOR_URL+"/v1/status",{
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
      try{
        const historyResponse=await fetch(MONITOR_URL+"/v1/history",{
          method:"GET",mode:"cors",credentials:"omit",cache:"no-store",
          signal:AbortSignal.timeout(3000),
        });
        const rawHistory:unknown=await historyResponse.json();
        if(!historyResponse.ok||!rawHistory||typeof rawHistory!=="object")
          throw Error("Riwayat tidak tersedia.");
        const result=rawHistory as Record<string,unknown>;
        if(result.version!=="HFM_V4_BACKGROUND_HISTORY_V1"||
          result.mode!=="LOCAL_PAPER_OBSERVATIONS_NOT_TRADES"||
          typeof result.total!=="number"||
          result.total<0||result.total>500||
          !Array.isArray(result.events)||result.events.length>500)
          throw Error("Format riwayat tidak sesuai.");
        const rawStats=result.observations;
        if(!rawStats||typeof rawStats!=="object"||
           Array.isArray(rawStats))throw Error("Statistik tidak tersedia.");
        const summary=rawStats as Record<string,unknown>;
        for(const key of [
          "signals","tpObserved","slObserved","gapAffectedTouches",
          "gapAffectedSignals","expired","pending",
        ]){
          if(typeof summary[key]!=="number"||
             !Number.isSafeInteger(summary[key])||
             (summary[key] as number)<0||
             (summary[key] as number)>500)
            throw Error("Jumlah observasi tidak valid.");
        }
        if(summary.signals!==result.total||
           (summary.gapAffectedSignals as number)>result.total||
           (summary.gapAffectedTouches as number)>
             (summary.gapAffectedSignals as number)||
           (summary.tpObserved as number)+(summary.slObserved as number)+
           (summary.expired as number)+(summary.pending as number)!==
             result.total)
          throw Error("Statistik tidak cocok dengan riwayat.");
        const events:BackgroundPaperEvent[]=[];
        for(const item of result.events){
          if(!item||typeof item!=="object")throw Error("Data riwayat tidak valid.");
          const record=item as Record<string,unknown>;
          if((record.side!=="BUY"&&record.side!=="SELL")||
             record.source!=="HFM_LIVE_PAPER_OBSERVATION"||
             typeof record.id!=="string"||
             typeof record.observedAt!=="string"||
             !Number.isFinite(Date.parse(record.observedAt))||
             typeof record.entry!=="number"||!Number.isFinite(record.entry)||
             typeof record.stopLoss!=="number"||!Number.isFinite(record.stopLoss)||
             typeof record.takeProfit!=="number"||!Number.isFinite(record.takeProfit))
            throw Error("Catatan harga tidak valid.");
          if(record.lastObservedQuoteAt!==undefined&&
             (typeof record.lastObservedQuoteAt!=="string"||
              !Number.isFinite(Date.parse(record.lastObservedQuoteAt))))
            throw Error("Waktu sampel terakhir tidak valid.");
          if(record.quoteSamples!==undefined||
             record.maxSampleGapMs!==undefined){
            if(!Number.isSafeInteger(record.quoteSamples)||
               (record.quoteSamples as number)<1||
               (record.quoteSamples as number)>1_000_000||
               !Number.isSafeInteger(record.maxSampleGapMs)||
               (record.maxSampleGapMs as number)<1||
               typeof record.lastObservedQuoteAt!=="string"||
               (record.maxSampleGapMs as number)>
                 Date.parse(record.lastObservedQuoteAt)-
                   Date.parse(record.observedAt as string))
              throw Error("Bukti cakupan sampel tidak valid.");
          }
          if(record.levelTouch!==undefined){
            if(!record.levelTouch||typeof record.levelTouch!=="object")
              throw Error("Hasil pemantauan tidak valid.");
            const t=record.levelTouch as Record<string,unknown>;
            if((t.kind!=="TP"&&t.kind!=="SL")||
               typeof t.at!=="string"||!Number.isFinite(Date.parse(t.at))||
               typeof t.quotePrice!=="number"||!Number.isFinite(t.quotePrice)||
               typeof t.gapDetected!=="boolean")
              throw Error("Sentuhan level tidak valid.");
          }
          if(record.expiredAt!==undefined&&
             (typeof record.expiredAt!=="string"||
              !Number.isFinite(Date.parse(record.expiredAt))))
            throw Error("Batas waktu pemantauan tidak valid.");
          events.push(item as BackgroundPaperEvent);
        }
        setHistory({
          version:"HFM_V4_BACKGROUND_HISTORY_V1",
          mode:"LOCAL_PAPER_OBSERVATIONS_NOT_TRADES",
          total:result.total,
          warning:typeof result.warning==="string"?result.warning.slice(0,180):"",
          observations:summary as BackgroundHistory["observations"],
          events,
        });
      }catch{setHistory(null);}
    }catch{setStatus(null);setHistory(null);}
  },[]);
  useEffect(()=>{
    const id=window.setTimeout(()=>{void refresh();},0);
    const timer=window.setInterval(()=>{void refresh();},15000);
    return ()=>{window.clearTimeout(id);window.clearInterval(timer);};
  },[refresh]);
  const exportHistory=()=>{
    if(!history||history.events.length===0)return;
    const file={
      schema:"HFM_V4_BACKGROUND_PAPER_LOG_V1",
      source:"LOCAL_HFM_PAPER_NOT_BROKER_VERIFIED",
      exportedAt:new Date().toISOString(),
      note:"Sinyal diamati lokal; bukan order atau hasil profit broker.",
      events:history.events.slice().reverse(),
    };
    const blob=new Blob([JSON.stringify(file,null,2)],{
      type:"application/json;charset=utf-8",
    });
    const objectUrl=URL.createObjectURL(blob);
    const anchor=document.createElement("a");
    anchor.href=objectUrl;
    anchor.download="HFM_V4_riwayat_pemantauan_lokal.json";
    anchor.click();
    window.setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
  };
  const toggle=async()=>{
    if(!status||busy)return;
    setBusy(true);setMessage("");
    try{
      const response=await fetch(MONITOR_URL+"/v1/settings",{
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
      {status?.enabled&&status.bridgeStatus==="WAIT"&&(
        <p role="status" className="mt-2 text-xs text-amber-200">
          HFM tidak LIVE saat ini. Pengamatan lanjutan berhenti sampai
          harga broker valid kembali; gerakan harga saat jeda tidak bisa
          direkonstruksi dari sampel.
        </p>
      )}
      {status&&history&&(
        <div className="mt-4 rounded-lg bg-slate-900/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white">
                Riwayat pemantauan lokal
              </h4>
              <p className="mt-1 text-xs text-slate-400">
                {history.total} sinyal paper tercatat di komputer ini.
              </p>
            </div>
            <button type="button" className="work-button-secondary"
              disabled={history.events.length===0} onClick={exportHistory}>
              Unduh riwayat JSON
            </button>
          </div>
          {history.warning&&(
            <p role="alert" className="mt-2 text-xs text-amber-200">
              {history.warning}
            </p>
          )}
          {history.total>0&&(
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                ["TP terlihat",history.observations.tpObserved],
                ["SL terlihat",history.observations.slObserved],
                ["Belum pasti",history.observations.pending+
                  history.observations.expired],
              ].map(([label,count])=>(
                <div key={label} className="rounded-md border border-white/10 p-2">
                  <p className="text-xs text-slate-400">{label}</p>
                  <p className="mt-1 text-lg font-semibold text-white">{count}</p>
                </div>
              ))}
            </div>
          )}
          {history.observations.gapAffectedSignals>0&&(
            <p className="mt-2 text-xs text-amber-200">
              Ada jeda lebih dari 15 detik pada{" "}
              {history.observations.gapAffectedSignals} sinyal;
              {history.observations.gapAffectedTouches} di antaranya
              memiliki sentuhan TP/SL teramati. Urutan TP/SL tidak
              diketahui di antara sampel.
            </p>
          )}
          <div className="mt-3 space-y-2">
            {history.events.slice(0,5).map(item=>(
              <div key={item.id} className="rounded-md border border-white/10 px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={"text-xs font-bold "+
                    (item.side==="BUY"?"text-emerald-200":"text-rose-200")}>
                    {item.side} · Entry {formatPrice(item.entry)}
                  </span>
                  <span className="text-xs text-slate-400">
                    {formatWita(item.observedAt)} WITA
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  SL {formatPrice(item.stopLoss)} · TP {formatPrice(item.takeProfit)}
                  {" · Paper, bukan order"}
                </p>
                <p className="mt-1 text-xs text-slate-300">
                  {item.levelTouch
                    ?(item.levelTouch.kind==="TP"?"TP terlihat":"SL terlihat")+
                      " · "+formatWita(item.levelTouch.at)+" WITA"
                    :item.expiredAt
                      ?"Pantauan 48 jam selesai · hasil tidak diketahui"
                      :"Menunggu pengamatan harga"}
                  {item.monitoringGap?" · Ada jeda data":""}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {typeof item.quoteSamples==="number"&&
                    typeof item.maxSampleGapMs==="number"
                    ?item.quoteSamples+" sampel harga HFM valid · interval "+
                      "terpanjang "+(item.maxSampleGapMs/1000).toFixed(1)+
                      " detik"
                    :item.lastObservedQuoteAt
                      ?"Riwayat lama: jumlah sampel tidak tersedia"
                      :"Belum ada sampel harga lanjutan"}
                </p>
              </div>
            ))}
            {history.events.length===0&&(
              <p className="text-xs text-slate-400">
                Belum ada sinyal baru yang tercatat sejak pemantauan diaktifkan.
              </p>
            )}
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-400">
            TP/SL di atas hanya berarti level terlihat pada sampel Bid/Ask
            HFM, bukan bukti posisi terisi atau target tercapai lebih dulu.
            Pergerakan di antara sampel bisa terlewat, sekalipun jeda
            yang terukur singkat. Jumlah sampel hanya menunjukkan frekuensi
            pengamatan, bukan kualitas eksekusi. Tidak ada win rate broker
            yang dihitung. Maksimal 500 sinyal tersimpan lokal.
          </p>
        </div>
      )}
      <p className="mt-3 text-xs leading-5 text-slate-400">
        Fitur ini untuk satu komputer dan tidak mencatat transaksi broker atau
        mengubah jurnal akun. Riwayat tersimpan lokal meskipun tab Chrome
        ditutup dan tersedia kembali setelah aplikasi direstart.
        Laptop dan MT5 Bridge harus tetap menyala untuk catatan baru.
        Notifikasi Windows dapat diblokir oleh pengaturan sistem.
        Tidak ada notifikasi ketika komputer dimatikan.
      </p>
    </details>
  );
}
