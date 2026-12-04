"use client";

import {useEffect,useRef,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import {evaluateHfmV4PaperSignal} from "@/lib/hfm-v4-paper-signal";
import {
  appendV4ForwardEntry,createV4ForwardEntry,readV4ForwardRecords,
  reviewV4ForwardEntry,v4ForwardStats,v4StorageKey,
  type HfmV4ForwardEntry,
} from "@/lib/hfm-v4-forward-journal";
import type {HfmMt5Snapshot} from "@/lib/hfm-mt5-bridge";
import {observeV4PaperLevels,v4ObservedLevelStats} from "@/lib/hfm-v4-paper-monitor";
import {planV4JournalRestore,v4SessionInsights} from "@/lib/hfm-v4-journal-insights";
import {HfmV4BackgroundMonitor} from "@/components/hfm-v4-background-monitor";
import {
  v4AlertLastSeenKey,v4AlertStorageKey,v4SignalAlertCandidate,
  v4ShouldNotify,v4LatestJournalSignal,
} from "@/lib/hfm-v4-signal-alert";

const show=(n:number,d=2)=>n.toLocaleString("id-ID",{
  minimumFractionDigits:d,maximumFractionDigits:d,
});
const displayTime=(v:string)=>new Date(v).toLocaleString("id-ID",{
  timeZone:"Asia/Makassar",day:"2-digit",month:"2-digit",
  hour:"2-digit",minute:"2-digit",second:"2-digit",
});
export function HfmV4PaperPanel({
  snapshot,nowMs,bridgeEnabled,
}:{
  snapshot:HfmMt5Snapshot|null;nowMs:number;bridgeEnabled:boolean;
}){
  const signal=evaluateHfmV4PaperSignal(
    bridgeEnabled?snapshot:null,new Date(nowMs||0),
  );
  const [userId,setUserId]=useState<string|null>(null);
  const [loaded,setLoaded]=useState(false);
  const [authError,setAuthError]=useState("");
  const [storageError,setStorageError]=useState("");
  const [recording,setRecording]=useState(false);
  const [records,setRecords]=useState<HfmV4ForwardEntry[]>([]);
  const [selectedId,setSelectedId]=useState("");
  const [exitPrice,setExitPrice]=useState("");
  const [importMessage,setImportMessage]=useState("");
  const [importing,setImporting]=useState(false);
  const [alertEnabled,setAlertEnabled]=useState(false);
  const [alertMessage,setAlertMessage]=useState("");
  const recordsRef=useRef(records);
  useEffect(()=>{recordsRef.current=records;},[records]);
  useEffect(()=>{
    let active=true;
    try{
      const supabase=createClient();
      void supabase.auth.getUser().then(({data,error})=>{
        if(!active)return;
        if(error||!data.user){
          setAuthError("Login Supabase diperlukan untuk jurnal per akun.");
          return;
        }
        setUserId(data.user.id);
      }).catch(()=>{
        if(active)setAuthError("Verifikasi sesi login gagal.");
      });
    }catch{
      const timer=window.setTimeout(()=>{
        if(active)setAuthError("Supabase belum dikonfigurasi.");
      },0);
      return ()=>{active=false;window.clearTimeout(timer);};
    }
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!userId)return;
    const timer=window.setTimeout(()=>{
      try{
        const key=v4StorageKey(userId);
        setRecords(readV4ForwardRecords(localStorage.getItem(key)));
        setRecording(localStorage.getItem(key+":optin")==="yes");
        setAlertEnabled(localStorage.getItem(v4AlertStorageKey(userId))==="yes");
        setLoaded(true);
      }catch{
        setStorageError("Penyimpanan browser tidak tersedia. Jurnal tidak aktif.");
      }
    },0);
    return ()=>window.clearTimeout(timer);
  },[userId]);
  useEffect(()=>{
    if(!loaded||!userId)return;
    try{
      localStorage.setItem(v4StorageKey(userId),JSON.stringify(records));
    }catch{
      const timer=window.setTimeout(()=>
        setStorageError("Gagal menyimpan jurnal di browser (kuota/privasi)."),0);
      return ()=>window.clearTimeout(timer);
    }
  },[records,userId,loaded]);
  useEffect(()=>{
    if(!loaded||!userId||!recording||signal.status!=="PAPER_SIGNAL")
      return;
    const candidate=createV4ForwardEntry(signal,new Date(nowMs));
    if(!candidate||records.some(x=>x.id===candidate.id))return;
    const timer=window.setTimeout(()=>{
      setRecords(previous=>appendV4ForwardEntry(previous,candidate));
    },0);
    return ()=>window.clearTimeout(timer);
  },[
    loaded,userId,recording,signal.status,signal.candleAt,
    signal.side,signal.entry,signal.quoteAt,nowMs,
    records,
  ]);
  useEffect(()=>{
    if(!loaded||!userId||!recording||!bridgeEnabled||!snapshot?.quote||!nowMs)
      return;
    const timer=window.setTimeout(()=>{
      setRecords(previous=>observeV4PaperLevels(previous,snapshot,new Date(nowMs)));
    },0);
    return ()=>window.clearTimeout(timer);
  },[
    loaded,userId,recording,bridgeEnabled,snapshot?.quote?.tickAt,
    snapshot?.generatedAt,
  ]);
  const alertCandidate=v4SignalAlertCandidate(signal,new Date(nowMs||0));
  useEffect(()=>{
    if(!loaded||!userId||!alertEnabled||!alertCandidate)return;
    const timer=window.setTimeout(()=>{
      if(!("Notification" in window)||Notification.permission!=="granted"){
        setAlertMessage("Izin notifikasi browser belum aktif. Klik Matikan, lalu Aktifkan kembali.");
        return;
      }
      try{
        const key=v4AlertLastSeenKey(userId);
        const seen=localStorage.getItem(key);
        if(!v4ShouldNotify(alertCandidate,true,seen))return;
        // Persist dedup before displaying, so reconnect/re-render never spams.
        localStorage.setItem(key,alertCandidate.id);
        const format=(n:number)=>n.toFixed(2);
        const info=alertCandidate.side+" · Entry "+format(alertCandidate.entry)+
          " · SL "+format(alertCandidate.stopLoss)+
          " · TP "+format(alertCandidate.takeProfit);
        try{
          const notice=new Notification("XAUUSDc · Sinyal "+alertCandidate.side+" (PAPER)",{
            body:info+" · Bukan instruksi transaksi otomatis.",
            tag:alertCandidate.id,
          });
          notice.onclick=()=>{
            window.focus();notice.close();
          };
          setAlertMessage("Notifikasi baru: "+info);
        }catch{
          setAlertMessage("Sinyal baru tersedia: "+info+
            ". Notifikasi desktop tidak berhasil ditampilkan.");
        }
      }catch{
        setAlertMessage("Browser tidak dapat menyimpan status notifikasi.");
      }
    },0);
    return ()=>window.clearTimeout(timer);
  },[loaded,userId,alertEnabled,alertCandidate]);
  useEffect(()=>{
    if(!alertEnabled||!loaded||!bridgeEnabled)return;
    const alive=()=>{
      if(document.visibilityState!=="visible"||
        !("Notification" in window)||Notification.permission!=="granted")
        return;
      // Suppress a duplicate Windows balloon when the same active browser
      // is already delivering this account's paper signal notification.
      void fetch("http://127.0.0.1:8766/v1/presence",{
        method:"POST",mode:"cors",credentials:"omit",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({alertsActive:true}),
        signal:AbortSignal.timeout(2500),
      }).catch(()=>{/* Browser notifications still work without worker. */});
    };
    const first=window.setTimeout(alive,0);
    const timer=window.setInterval(alive,10000);
    return ()=>{window.clearTimeout(first);window.clearInterval(timer);};
  },[alertEnabled,loaded,bridgeEnabled]);
  const stats=v4ForwardStats(records);
  const observations=v4ObservedLevelStats(records);
  const sessions=v4SessionInsights(records);
  const latestJournal=v4LatestJournalSignal(records);
  const record=records.find(r=>r.id===selectedId&&r.outcome==="PENDING");
  const toggleAlert=async()=>{
    if(!userId||!loaded)return;
    try{
      const key=v4AlertStorageKey(userId);
      if(alertEnabled){
        localStorage.setItem(key,"no");
        setAlertEnabled(false);
        setAlertMessage("Notifikasi dimatikan.");
        return;
      }
      if(!("Notification" in window)||!window.isSecureContext){
        setAlertMessage("Notifikasi desktop tidak didukung di browser atau alamat ini.");
        return;
      }
      let permission=Notification.permission;
      if(permission!=="granted")permission=await Notification.requestPermission();
      if(permission!=="granted"){
        setAlertMessage("Izin notifikasi tidak diberikan. Aktifkan di pengaturan Chrome jika diperlukan.");
        return;
      }
      // Enabling notifications must not replay the signal already on screen.
      if(alertCandidate){
        localStorage.setItem(v4AlertLastSeenKey(userId),alertCandidate.id);
      }
      localStorage.setItem(key,"yes");
      setAlertEnabled(true);
      setAlertMessage("Notifikasi aktif untuk sinyal BUY/SELL baru selama halaman terbuka.");
    }catch{
      setAlertMessage("Pengaturan notifikasi tidak dapat disimpan.");
    }
  };
  const testAlert=()=>{
    if(!alertEnabled||!("Notification" in window)||
       Notification.permission!=="granted"){
      setAlertMessage("Notifikasi belum aktif atau izin Chrome belum tersedia.");
      return;
    }
    try{
      new Notification("Market Intelligence AI · TES notifikasi",{
        body:"Ini hanya percobaan pemberitahuan, BUKAN sinyal BUY/SELL atau rekomendasi entry.",
        tag:"market-v4-notification-test",
      });
      setAlertMessage("Notifikasi tes diminta ke Chrome. Ini bukan sinyal trading.");
    }catch{
      setAlertMessage("Chrome tidak dapat menampilkan notifikasi tes. Periksa izin situs.");
    }
  };
  const toggle=()=>{
    if(!userId||!loaded)return;
    const next=!recording;
    try{
      localStorage.setItem(v4StorageKey(userId)+":optin",next?"yes":"no");
      setRecording(next);
    }catch{setStorageError("Pengaturan pelacakan tidak dapat disimpan.");}
  };
  const update=(mode:"SKIPPED"|"REVIEWED")=>{
    if(!record)return;
    const price=Number(exitPrice);
    if(mode==="REVIEWED"&&(!Number.isFinite(price)||price<=0)){
      setStorageError("Masukkan harga keluar yang valid dari hasil percobaan.");
      return;
    }
    const now=new Date();
    if(now.valueOf()<Date.parse(record.capturedAt)+60000){
      setStorageError("Hasil baru bisa dicatat setidaknya 1 menit setelah sinyal.");
      return;
    }
    setRecords(previous=>reviewV4ForwardEntry(
      previous,record.id,mode==="SKIPPED"
        ?{outcome:"SKIPPED"}
        :{outcome:"REVIEWED",exitPrice:price},
      now,
    ));
    setSelectedId("");setExitPrice("");setStorageError("");
  };
  const restoreJson=async(file:File|undefined)=>{
    if(!file||!userId||!loaded||importing)return;
    setImporting(true);setImportMessage("");
    try{
      if(file.size>4_000_000)throw Error("File terlalu besar (maksimal 4 MB).");
      const raw=await file.text();
      // Restore is an intentional local action; do not send file to a server.
      const plan=planV4JournalRestore(recordsRef.current,raw,userId);
      const key=v4StorageKey(userId);
      // Write first; failed browser quota must not replace the active journal.
      localStorage.setItem(key,JSON.stringify(plan.records));
      setRecords(plan.records);
      setImportMessage(
        plan.added+" sinyal dipulihkan, "+
        plan.alreadyPresent+" sudah ada dan tidak ditimpa."+
        (plan.legacyWithoutAccountId
          ?" File lama tanpa identitas akun: pastikan ini cadangan milikmu.":"")
      );
    }catch(cause){
      setImportMessage(cause instanceof Error
        ?"Impor dibatalkan: "+cause.message
        :"File tidak dapat dibaca.");
    }finally{setImporting(false);}
  };
  const exportJson=()=>{
    const blob=new Blob([JSON.stringify({
      schema:"HFM_V4_FORWARD_PAPER_LOCAL_V1",
      accountId:userId,
      exportedAt:new Date().toISOString(),
      verdict:"USER_REPORTED_NOT_BROKER_VERIFIED",
      stats,observations,records,
    },null,2)],{type:"application/json;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download="HFM_V4_forward_paper_journal.json";
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return (
    <section aria-label="Rekomendasi Gold V4" className="rounded-xl border border-white/10 bg-white/[.025] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-white">Rekomendasi Gold</h3>
          <p className="mt-1 text-xs text-slate-400">V4 · 06.00–22.00 WITA · HFM LIVE</p>
        </div>
        <span role="status" className={"rounded-lg px-4 py-2 text-base font-bold "+
          (signal.status==="PAPER_SIGNAL"
            ?signal.side==="BUY"?"bg-emerald-500/15 text-emerald-200":"bg-rose-500/15 text-rose-200"
            :"bg-amber-500/10 text-amber-100")}>
          {signal.status==="PAPER_SIGNAL"?signal.side:"WAIT"}
        </span>
      </div>
      {signal.status==="PAPER_SIGNAL"?(
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Entry",show(signal.entry!)],
            ["Stop Loss",show(signal.stopLoss!)],
            ["Take Profit",show(signal.takeProfit!)],
            ["Risk / Reward","1 : "+show(signal.plannedRr!,1)],
          ].map(([label,value])=>(
            <div key={label} className="rounded-lg bg-slate-900/70 p-3">
              <p className="text-xs text-slate-400">{label}</p>
              <p className="mt-1 text-lg font-bold text-white">{value}</p>
            </div>
          ))}
          <p className="col-span-2 text-xs text-slate-400 sm:col-span-4">
            Harga referensi {signal.quoteAt?displayTime(signal.quoteAt)+" WITA":"—"};
            bukan jaminan harga order terisi.
          </p>
        </div>
      ):(
        <p className="mt-4 rounded-lg bg-amber-400/[.06] px-3 py-3 text-sm text-amber-100">
          {signal.reason}
        </p>
      )}
      {signal.status==="WAIT"&&latestJournal&&(
        <p className="mt-2 text-xs text-slate-400">
          Sinyal tercatat terakhir: {latestJournal.side} · {show(latestJournal.entry)}
          {" · "}{displayTime(latestJournal.capturedAt)} WITA
          {" · "}<span className="text-amber-200">historis, bukan entry sekarang</span>
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <div>
          <h4 className="font-semibold text-white">Catatan Sinyal</h4>
          <p className="mt-1 text-xs text-slate-400">
            {recording?"Pencatatan aktif selama halaman dan MT5 menyala."
              :"Aktifkan untuk menyimpan sinyal yang muncul."}
          </p>
        </div>
        <button type="button" className="work-button-secondary"
          disabled={!loaded||!userId||!!storageError} onClick={toggle}>
          {recording?"Hentikan pencatatan":"Aktifkan pencatatan"}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="work-button-secondary"
          disabled={!loaded||!userId} onClick={()=>{void toggleAlert();}}>
          {alertEnabled?"Matikan notifikasi":"Aktifkan notifikasi BUY/SELL"}
        </button>
        {alertEnabled&&(
          <button type="button" className="text-xs font-semibold text-cyan-200 underline"
            onClick={testAlert}>Tes notifikasi</button>
        )}
        <span className="text-xs text-slate-400">
          {alertEnabled?"Aktif selama browser dan MT5 berjalan."
            :"Opsional · membutuhkan izin browser."}
        </span>
      </div>
      {alertMessage&&(
        <p role="status" className="mt-2 text-xs text-slate-300">{alertMessage}</p>
      )}
      {(authError||storageError)&&(
        <p role="alert" className="mt-2 text-xs text-amber-200">{authError||storageError}</p>
      )}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          ["Sinyal",stats.signals],
          ["Sudah dinilai",stats.reviewed],
          ["Win rate manual",stats.winRate===null?"—":show(stats.winRate*100,1)+"%"],
        ].map(([label,value])=>(
          <div key={label} className="rounded-lg bg-slate-900/60 p-3">
            <p className="text-xs text-slate-400">{label}</p>
            <p className="mt-1 text-lg font-bold text-white">{value}</p>
          </div>
        ))}
      </div>
      {observations.tpObserved+observations.slObserved>0&&(
        <div className="mt-3 rounded-lg border border-white/10 p-3">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <span className="text-emerald-200">TP tersentuh: {observations.tpObserved}</span>
            <span className="text-rose-200">SL tersentuh: {observations.slObserved}</span>
            {observations.withDataGap>0&&(
              <span className="text-amber-100">
                Ada jeda data: {observations.withDataGap}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Pengamatan harga tiap beberapa detik, bukan hasil transaksi.
            Ini tidak menambah win rate manual.
          </p>
        </div>
      )}
      {records.length>0&&(
        <div className="mt-4 space-y-2">
          <h4 className="text-sm font-semibold text-white">Riwayat Terbaru</h4>
          {records.slice(-5).reverse().map(r=>(
            <div key={r.id} className="rounded-lg border border-white/10 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-white">
                  {r.side} · {show(r.entry)} · SL {show(r.stopLoss)} · TP {show(r.takeProfit)}
                </span>
                <span className="text-xs text-slate-300">
                  {r.outcome==="REVIEWED"
                    ?(r.pnlR!>=0?"Untung/impas":"Rugi")+" "+show(r.pnlR!)+"R"
                    :r.outcome==="SKIPPED"?"Tidak diambil":"Belum dinilai"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {displayTime(r.capturedAt)} WITA
              </p>
              {r.levelTouch&&(
                <p className={"mt-1 text-xs font-semibold "+
                  (r.levelTouch.kind==="TP"?"text-emerald-200":"text-rose-200")}>
                  Harga {r.levelTouch.kind} tersentuh pada {displayTime(r.levelTouch.at)} WITA
                  {r.levelTouch.gapDetected?" · Ada jeda pemantauan":""}
                  {" · BUKAN fill broker"}
                </p>
              )}
              {r.outcome==="PENDING"&&(
                <button type="button" className="mt-2 text-xs font-semibold text-cyan-200 underline"
                  onClick={()=>{setSelectedId(r.id);setExitPrice("");}}>
                  Masukkan hasil
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {record&&(
        <div className="mt-3 rounded-lg border border-cyan-400/20 p-3">
          <p className="text-sm font-semibold text-white">
            Hasil {record.side} · Entry {show(record.entry)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Isi harga keluar sebenarnya dari percobaan demo; statistik belum diverifikasi broker.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input type="number" min="0.01" step="0.01" aria-label="Harga keluar"
              placeholder="Harga keluar" value={exitPrice}
              onChange={e=>setExitPrice(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-white/20 bg-slate-950 px-3 py-2 text-white"/>
            <button type="button" className="work-button-secondary"
              onClick={()=>update("REVIEWED")}>Simpan hasil</button>
            <button type="button" className="work-button-secondary"
              onClick={()=>update("SKIPPED")}>Tidak diambil</button>
            <button type="button" className="work-button-secondary"
              onClick={()=>setSelectedId("")}>Batal</button>
          </div>
        </div>
      )}
      {records.length>0&&(
        <details className="mt-4 rounded-lg border border-white/10 px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium text-slate-200">
            Performa menurut jam WITA
          </summary>
          <p className="mt-2 text-xs text-slate-400">
            Jumlah sinyal dan hasil manual per rentang waktu. Belum digunakan
            untuk memilih jam terbaik tanpa sampel independen yang memadai.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[470px] text-left text-xs text-slate-200">
              <thead className="border-b border-white/10 text-slate-400">
                <tr>
                  <th scope="col" className="py-2 pr-2">Jam WITA</th>
                  <th scope="col" className="py-2 pr-2">Sinyal</th>
                  <th scope="col" className="py-2 pr-2">Dinilai</th>
                  <th scope="col" className="py-2 pr-2">Win rate manual</th>
                  <th scope="col" className="py-2">TP/SL tersentuh</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map(row=>(
                  <tr key={row.label} className="border-b border-white/5">
                    <td className="py-2 pr-2 whitespace-nowrap">{row.label}</td>
                    <td className="py-2 pr-2">{row.signals}</td>
                    <td className="py-2 pr-2">{row.stats.reviewed}</td>
                    <td className="py-2 pr-2">
                      {row.stats.reviewed>=30&&row.stats.winRate!==null
                        ?show(row.stats.winRate*100,1)+"%"
                        :"—"}
                    </td>
                    <td className="py-2">
                      {row.tpTouched} / {row.slTouched}
                      {row.withDataGap>0
                        ?<span className="ml-1 text-amber-200">
                          ({row.withDataGap} jeda)
                        </span>:null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Win rate per jam ditampilkan setelah minimal 30 hasil manual,
            dan tetap bukan bukti akurasi. Sentuhan harga bukan transaksi.
          </p>
        </details>
      )}
      <HfmV4BackgroundMonitor />
      <details className="mt-3 rounded-lg border border-white/10 px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium text-slate-200">
          Cadangkan / pulihkan jurnal
        </summary>
        <p className="mt-2 text-xs leading-5 text-slate-400">
          Cadangkan sebelum mengganti browser atau menghapus data.
          Impor hanya menerima JSON strategi V4 ini;
          sinyal yang sudah tersimpan tidak akan ditimpa.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className="work-button-secondary"
            disabled={!loaded||!userId} onClick={exportJson}>
            Unduh cadangan JSON
          </button>
          <label className="text-xs text-slate-300">
            Pulihkan dari file
            <input type="file" accept=".json,application/json"
              disabled={!loaded||!userId||importing}
              aria-label="Pilih file cadangan jurnal V4"
              className="mt-1 block w-full max-w-xs text-xs text-slate-300"
              onChange={e=>{
                const file=e.currentTarget.files?.[0];
                e.currentTarget.value="";
                void restoreJson(file);
              }}/>
          </label>
        </div>
        {importMessage&&(
          <p role="status" className="mt-2 text-xs text-slate-200">
            {importMessage}
          </p>
        )}
      </details>
      <details className="mt-4 rounded-lg border border-white/10 px-3 py-2 text-sm">
        <summary className="cursor-pointer font-medium text-slate-200">Detail hasil & catatan penting</summary>
        <div className="mt-3 space-y-2 text-xs leading-5 text-slate-300">
          <p>{stats.wins} untung · {stats.losses} rugi · {stats.breakeven} impas ·
            {stats.pending} belum dinilai · {stats.skipped} tidak diambil.
            Net R {show(stats.netR)} · Profit factor {stats.profitFactor===null?"—":show(stats.profitFactor)}
            · Drawdown {show(stats.maxDrawdownR)}R.
          </p>
          <p>Notifikasi hanya muncul saat halaman browser terbuka, akses browser diizinkan,
            dan HFM LIVE menghasilkan sinyal baru. Tidak ada push saat laptop/browser mati
            atau tab ditutup; tidak ada order MT5.</p>
          <p>Jam 06.00–22.00 WITA belum diuji independen. Win rate belum terbukti 75%.
            Sinyal hanya untuk demo/paper, tanpa order otomatis. Kalender berita
            CPI/NFP/PPI/FOMC belum terintegrasi.</p>
          <p>Harga TP/SL yang teramati hanya berdasarkan snapshot broker saat
            browser dan Bridge terbuka. Harga bisa menyentuh kedua level
            di antara polling, terutama ketika jaringan/laptop terputus.
            Saat terdapat jeda, hasil pengamatan tidak memastikan urutan
            sentuhan TP dan SL, dan tidak dianggap transaksi riil.</p>
          <p>Data jurnal disimpan hanya di browser ini dan terpisah per akun.
            Ekspor secara berkala. Hasil manual tidak memverifikasi eksekusi broker,
            biaya, spread riil saat order, atau slippage.</p>
          <button type="button" className="work-button-secondary" onClick={exportJson}>
            Ekspor jurnal JSON
          </button>
        </div>
      </details>
    </section>
  );
}
