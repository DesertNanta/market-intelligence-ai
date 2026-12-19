"use client";

import { useEffect,useState } from "react";
import Link from "next/link";
import { Activity,ArrowUpRight,RefreshCw,Trash2,ShieldAlert } from "lucide-react";
import type { SavedSignalSnapshot } from "@/lib/saved-signal-lifecycle";
import type { NextSessionOutcomeStatus } from "@/lib/signal-outcome-audit";

type ListResponse={
  ok:boolean;snapshots?:SavedSignalSnapshot[];message?:string;warnings?:string[];
};
type ChangeResponse={
  ok:boolean;snapshot?:SavedSignalSnapshot;message?:string;recentlyChecked?:boolean;
};

const labels:Record<NextSessionOutcomeStatus,string>={
  NO_TRIGGER:"Tidak terpicu pada sesi berikutnya",
  ENTRY_RANGE_ONLY:"Entry dalam rentang; hasil belum pasti",
  TP1_RANGE_TOUCHED:"TP1 tersentuh rentang EOD (bukan profit)",
  TP2_RANGE_TOUCHED:"TP2 tersentuh rentang EOD (bukan profit)",
  STOP_RANGE_TOUCHED:"SL tersentuh rentang EOD (bukan fill)",
  AMBIGUOUS_INTRABAR:"Ambigu: urutan entry/SL/TP tidak diketahui",
  OPEN_GAP_UNPRICED:"Gap melewati entry; harga fill tidak diketahui",
  EXIT_ALERT_RANGE_TOUCHED:"Peringatan keluar saham masuk rentang EOD",
};
const format=(value:number,market:SavedSignalSnapshot["market"])=>
  (market==="IDX"?"Rp":"$")+value.toLocaleString(
    market==="IDX"?"id-ID":"en-US",{maximumFractionDigits:market==="IDX"?0:3});
const datetime=(date:string|null)=>date?new Date(date).toLocaleString("id-ID",{
  dateStyle:"medium",timeStyle:"short",
}):"Belum pernah diperiksa";

export function SavedSignalMonitor(){
  const [items,setItems]=useState<SavedSignalSnapshot[]>([]);
  const [loading,setLoading]=useState(true);
  const [pendingKey,setPendingKey]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [note,setNote]=useState("");
  useEffect(()=>{
    let live=true;
    void fetch("/api/market/signals",{method:"GET",credentials:"same-origin",cache:"no-store"})
      .then(async response=>{
        const data=await response.json() as ListResponse;
        if(!response.ok||!data.ok)throw Error(data.message??"Tidak dapat memuat riwayat.");
        if(live)setItems(data.snapshots??[]);
      }).catch(cause=>{if(live)setError(cause instanceof Error?cause.message:"Gagal memuat.");})
      .finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;};
  },[]);
  async function review(item:SavedSignalSnapshot){
    if(pendingKey)return;
    setPendingKey(item.key);setError("");setNote("");
    try{
      const response=await fetch("/api/market/signals",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({action:"REVIEW",key:item.key}),
      });
      const data=await response.json() as ChangeResponse;
      if(!response.ok||!data.ok||!data.snapshot)
        throw Error(data.message??"Pemeriksaan EOD tidak berhasil.");
      setItems(current=>current.map(existing=>
        existing.key===item.key?data.snapshot!:existing));
      setNote(data.recentlyChecked?
        "Pemeriksaan terbaru masih berlaku; tidak ada permintaan EODHD berulang dalam 15 menit.":
        "Riwayat telah diperiksa pada candle EOD berikutnya. Sentuhan harga bukan bukti transaksi.");
    }catch(cause){setError(cause instanceof Error?cause.message:"Pemeriksaan gagal.");}
    finally{setPendingKey(null);}
  }
  async function remove(item:SavedSignalSnapshot){
    if(pendingKey||!window.confirm("Hapus snapshot "+item.symbol+" tanggal "+
      item.plan.referenceDate+"? Tindakan ini tidak bisa dibatalkan."))return;
    setPendingKey(item.key);setError("");setNote("");
    try{
      const response=await fetch("/api/market/signals?key="+encodeURIComponent(item.key),{
        method:"DELETE",credentials:"same-origin",cache:"no-store",
      });
      const data=await response.json() as {ok:boolean;message?:string};
      if(!response.ok||!data.ok)throw Error(data.message??"Gagal menghapus.");
      setItems(current=>current.filter(x=>x.key!==item.key));
      setNote("Snapshot telah dihapus dari akun.");
    }catch(cause){setError(cause instanceof Error?cause.message:"Penghapusan gagal.");}
    finally{setPendingKey(null);}
  }

  return (
    <section className="work-card p-6" aria-label="Riwayat sinyal tersimpan secara privat">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Activity size={19} className="text-cyan-300"/>
            Riwayat rekomendasi BUY/SELL tersimpan
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
            Snapshot rekomendasi EOD dibuat oleh server dan tersimpan hanya di akunmu.
            Status tidak dihitung diam-diam: tekan <strong>Periksa EOD berikutnya</strong>
            untuk mengevaluasi satu candle setelah tanggal sinyal. Maksimal 40 snapshot.
          </p>
        </div>
        <span className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-300">
          {items.length} / 40 tersimpan
        </span>
      </div>
      <p className="mt-3 flex items-start gap-2 text-xs leading-6 text-amber-100">
        <ShieldAlert size={16} className="mt-1 shrink-0"/>
        Snapshot belum otomatis diperbarui, bukan open position. TP/SL dalam rentang EOD
        tidak dapat dijadikan bukti order, realisasi laba, atau perkiraan profit berikutnya.
      </p>
      {error&&<p role="alert" className="mt-3 rounded-lg border border-rose-400/20 p-3 text-sm text-rose-200">{error}</p>}
      {note&&<p role="status" className="mt-3 rounded-lg border border-cyan-400/20 p-3 text-xs text-cyan-200">{note}</p>}
      {loading?(
        <p className="mt-5 text-sm text-slate-400">Memuat snapshot Supabase…</p>
      ):items.length===0?(
        <div className="mt-5 rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">
          Belum ada sinyal yang disimpan. Buka <Link className="font-semibold text-cyan-200 underline"
            href="/workspace/stock">analisis saham</Link> atau{" "}
          <Link className="font-semibold text-cyan-200 underline" href="/workspace/gold">Gold XAUUSD</Link>,
          lalu tekan Simpan sinyal pada rekomendasi BUY/SELL yang valid.
        </div>
      ):(
        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {items.map(item=>{
            const setup=item.plan.mainSetup;
            const exit=item.plan.stockExitAlert;
            const observed=item.observation;
            return (
              <article key={item.key} className="rounded-xl border border-white/10 bg-white/[.025] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold text-white">
                      {item.symbol} · {item.plan.decision==="SELL"&&item.market==="IDX"
                        ?"SELL/EXIT":item.plan.decision}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Sinyal {item.plan.referenceDate} · Disimpan {datetime(item.savedAt)}
                    </p>
                  </div>
                  <span className="rounded-md border border-white/15 px-2 py-1 text-[11px] text-slate-200">
                    {item.market==="IDX"?"BEI EOD":"XAUUSD EOD"}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs text-slate-300">
                  <p>Entry/level keluar
                    <span className="mt-1 block font-semibold text-slate-100">
                      {setup?format(setup.entry,item.market):
                        exit?format(exit.belowPrice,item.market):"–"}
                    </span>
                  </p>
                  <p>Stop Loss
                    <span className="mt-1 block font-semibold text-slate-100">
                      {setup?format(setup.stopLoss,item.market):"Tidak berlaku"}
                    </span>
                  </p>
                  <p>TP1
                    <span className="mt-1 block font-semibold text-slate-100">
                      {setup?format(setup.takeProfit1,item.market):"Tidak berlaku"}
                    </span>
                  </p>
                  <p>TP2
                    <span className="mt-1 block font-semibold text-slate-100">
                      {setup?format(setup.takeProfit2,item.market):"Tidak berlaku"}
                    </span>
                  </p>
                </div>
                <div className="mt-4 rounded-lg border border-white/10 p-3">
                  <p className="text-xs font-semibold text-amber-100">
                    {observed?labels[observed.status]:"BELUM DIKONFIRMASI · Menunggu pemeriksaan sesi EOD berikutnya"}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    {observed?"Candle yang diperiksa: "+observed.followingSessionDate+". "+observed.note:
                      "Status tidak berarti rencana masih aktif atau dapat dieksekusi."}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Terakhir diperiksa: {datetime(item.lastCheckedAt)}
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" disabled={pendingKey!==null}
                    onClick={()=>void review(item)}
                    className="work-button">
                    <RefreshCw size={15} className={pendingKey===item.key?"animate-spin":""}/>
                    {pendingKey===item.key?"Memeriksa…":"Periksa EOD berikutnya"}
                  </button>
                  <button type="button" disabled={pendingKey!==null}
                    onClick={()=>void remove(item)}
                    className="inline-flex items-center gap-2 rounded-lg border border-rose-400/20 px-3 py-2 text-xs font-semibold text-rose-200">
                    <Trash2 size={14}/> Hapus
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Link href="/workspace/stock" className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-cyan-200">
        Analisis saham lainnya <ArrowUpRight size={14}/>
      </Link>
    </section>
  );
}
