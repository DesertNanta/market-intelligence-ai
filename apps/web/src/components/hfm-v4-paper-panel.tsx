"use client";

import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import {evaluateHfmV4PaperSignal} from "@/lib/hfm-v4-paper-signal";
import {
  appendV4ForwardEntry,createV4ForwardEntry,readV4ForwardRecords,
  reviewV4ForwardEntry,v4ForwardStats,v4StorageKey,
  type HfmV4ForwardEntry,
} from "@/lib/hfm-v4-forward-journal";
import type {HfmMt5Snapshot} from "@/lib/hfm-mt5-bridge";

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
  const stats=v4ForwardStats(records);
  const record=records.find(r=>r.id===selectedId&&r.outcome==="PENDING");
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
  const exportJson=()=>{
    const blob=new Blob([JSON.stringify({
      schema:"HFM_V4_FORWARD_PAPER_LOCAL_V1",
      exportedAt:new Date().toISOString(),
      verdict:"USER_REPORTED_NOT_BROKER_VERIFIED",
      stats,records,
    },null,2)],{type:"application/json;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download="HFM_V4_forward_paper_journal.json";
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return (
    <section aria-label="Strategi V4 sinyal Gold dan jurnal forward"
      className="rounded-xl border border-cyan-400/20 bg-cyan-400/[.035] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-cyan-200">
            V4 · FORWARD PAPER SIGNAL · READ ONLY
          </p>
          <h3 className="mt-1 text-lg font-semibold text-white">
            US Session Pullback · rekomendasi saat harga LIVE
          </h3>
          <p className="mt-2 text-xs leading-6 text-slate-300">
            H4/H1 EMA50/200 + ADX14 H1 → pullback M15 EMA20/50 + RSI
            → breakout M5. Sesi 14.00–20.00 UTC (22.00–04.00 WITA).
            Harga entry referensi mengikuti Bid/Ask HFM saat diperiksa;
            SL struktur M5, target hipotesis 4R.
            Tidak ada order yang dikirim ke MT5.
          </p>
        </div>
        <span className={"rounded-lg border px-3 py-2 text-sm font-bold "+
          (signal.status==="PAPER_SIGNAL"
            ?"border-cyan-400/30 text-cyan-100"
            :"border-amber-400/30 text-amber-100")}>
          {signal.status==="PAPER_SIGNAL"
            ?signal.side+" · PAPER SIGNAL":"WAIT"}
        </span>
      </div>
      {signal.status==="PAPER_SIGNAL"?(
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Entry referensi sekarang",show(signal.entry!)],
              ["Stop Loss",show(signal.stopLoss!)],
              ["Take Profit",show(signal.takeProfit!)],
              ["RR bruto indikatif","1:"+show(signal.plannedRr!)],
            ].map(([label,value])=>(
              <div className="rounded-lg border border-white/10 p-3" key={label}>
                <p className="text-xs text-slate-400">{label}</p>
                <p className="mt-1 font-semibold text-white">{value}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs leading-6 text-slate-300">
            Harga broker saat tick: {signal.quoteAt
              ?displayTime(signal.quoteAt)+" WITA":"—"}.
            {" "}Entry referensi ini bersifat sementara: berubah
            mengikuti Bid/Ask, dan tidak membuktikan harga order benar-benar terisi.
          </p>
        </>
      ):(
        <p role="status" className="mt-3 rounded-lg border border-amber-400/20 p-3 text-sm text-amber-100">
          {signal.reason}
        </p>
      )}
      <p className="mt-3 text-xs leading-6 text-amber-100">
        V4 belum memiliki bukti win rate 75% atau backtest independen.
        Hipotesisnya memanfaatkan temuan eksploratif V3, tetapi model
        eksekusi harga live berbeda dari backtest V3.
        Berita CPI/NFP/PPI/FOMC belum diperiksa otomatis.
        Semua sinyal hanya untuk uji demo/paper, bukan entry otomatis
        atau instruksi menggunakan dana riil.
      </p>
      <div className="mt-4 rounded-lg border border-white/10 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-white">Forward Signal Journal</p>
            <p className="mt-1 text-xs leading-5 text-slate-300">
              Setelah diaktifkan, setiap sinyal valid di candle M5
              baru dicatat sekali beserta harga saat pertama kali terlihat.
              Jurnal bekerja hanya saat halaman dan bridge aktif.
            </p>
          </div>
          <button type="button" className="work-button-secondary"
            disabled={!loaded||!userId||!!storageError}
            onClick={toggle}>
            {recording?"Hentikan pencatatan":"Aktifkan pencatatan paper"}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Penyimpanan lokal pada browser ini, dipisahkan berdasarkan
          akun login. Tidak dikirim ke Supabase atau broker.
          Jika browser/storage dihapus, jurnal bisa hilang: gunakan
          ekspor JSON sebagai cadangan.
        </p>
        {(authError||storageError)&&(
          <p role="alert" className="mt-2 text-xs text-amber-100">
            {authError||storageError}
          </p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Sinyal terekam",stats.signals],
            ["Belum dinilai",stats.pending],
            ["Hasil diperiksa manual",stats.reviewed],
            ["Win rate dilaporkan",stats.winRate===null?"—":show(stats.winRate*100,1)+"%"],
          ].map(([label,value])=>(
            <div key={label} className="rounded-lg border border-white/10 p-3">
              <p className="text-xs text-slate-400">{label}</p>
              <p className="mt-1 font-semibold text-slate-100">{value}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs leading-6 text-slate-300">
          Hasil: {stats.wins} profit · {stats.losses} rugi ·
          {" "}{stats.breakeven} impas · {stats.skipped} tidak diambil ·
          {" "}Net R kotor {show(stats.netR)} ·
          {" "}Rata-rata {stats.meanR===null?"—":show(stats.meanR)}R ·
          {" "}PF {stats.profitFactor===null?"—":show(stats.profitFactor)} ·
          {" "}Max DD {show(stats.maxDrawdownR)}R.
          Win rate dihitung hanya dari {stats.reviewed} hasil yang
          kamu catat, BUKAN diverifikasi dari eksekusi broker.
        </p>
        <p className="mt-2 text-xs leading-5 text-amber-100">
          {stats.reviewed<100
            ?"Sampel kurang dari 100 hasil terlapor: belum cukup untuk menilai keandalan."
            :"Sampel 100+ tetap memerlukan pembuktian biaya, keseluruhan sinyal dan verifikasi broker."}
          {" "}Jangan mengabaikan sinyal yang kalah atau belum dinilai;
          cek juga proporsi hasil yang belum dilaporkan. Statistik R,
          profit factor dan drawdown belum mencakup komisi, swaps dan
          slippage broker; hasil yang terlapor tidak boleh diperlakukan
          sebagai performa akun.
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-200">
            Rekomendasi terakhir (maks. 12 ditampilkan)
          </p>
          <button type="button" onClick={exportJson} disabled={!records.length}
            className="work-button-secondary">
            Ekspor jurnal JSON
          </button>
        </div>
        <div className="mt-2 space-y-2">
          {records.length===0&&(
            <p className="text-xs text-slate-400">
              Belum ada sinyal yang dicatat. Aktifkan pencatatan
              dan biarkan Gold serta bridge terbuka saat pasar aktif.
            </p>
          )}
          {records.slice(-12).reverse().map(r=>(
            <div key={r.id} className="rounded-lg border border-white/10 p-3 text-xs">
              <div className="flex flex-wrap justify-between gap-2">
                <p className="font-semibold text-slate-100">
                  {r.side} · {show(r.entry)} · SL {show(r.stopLoss)}
                  {" · "}TP {show(r.takeProfit)}
                </p>
                <span className="text-slate-300">
                  {r.outcome==="REVIEWED"
                    ?(r.pnlR!>=0?"PROFIT/IMPAS":"RUGI")+" "+show(r.pnlR!)+"R"
                    :r.outcome==="SKIPPED"?"TIDAK DIAMBIL":"BELUM DINILAI"}
                </span>
              </div>
              <p className="mt-1 text-slate-400">
                Dicatat {displayTime(r.capturedAt)} WITA ·
                candle M5 {displayTime(r.candleAt)} WITA
              </p>
              {r.outcome==="PENDING"&&(
                <button type="button"
                  className="mt-2 text-cyan-200 underline"
                  onClick={()=>{setSelectedId(r.id);setExitPrice("");}}>
                  Masukkan hasil percobaan
                </button>
              )}
            </div>
          ))}
        </div>
        {record&&(
          <div className="mt-3 rounded-lg border border-cyan-400/25 p-3">
            <p className="text-sm font-semibold text-white">
              Laporkan hasil · {record.side} dari {show(record.entry)}
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-300">
              Masukkan harga keluar yang benar-benar kamu amati/eksekusi.
              R dihitung dari harga entry rekomendasi yang dibekukan,
              tanpa biaya transaksi. Tidak ada verifikasi otomatis.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input type="number" min="0.01" step="0.01"
                placeholder="Harga keluar" value={exitPrice}
                onChange={e=>setExitPrice(e.target.value)}
                className="min-w-0 flex-1 rounded-md border border-white/20 bg-slate-950 px-3 py-2 text-white"
              />
              <button type="button" className="work-button-secondary"
                onClick={()=>update("REVIEWED")}>Simpan hasil</button>
              <button type="button" className="work-button-secondary"
                onClick={()=>update("SKIPPED")}>Tidak diambil</button>
              <button type="button" className="work-button-secondary"
                onClick={()=>setSelectedId("")}>Batal</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
