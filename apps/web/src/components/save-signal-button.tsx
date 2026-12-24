"use client";

import { useState } from "react";
import Link from "next/link";
import { BookmarkPlus, CheckCircle2, LoaderCircle } from "lucide-react";
import type { ConditionalTradePlan } from "@/lib/conditional-trade-plan";

export function SaveSignalButton({plan}:{plan:ConditionalTradePlan}) {
  const [loading,setLoading]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState("");
  const possible=plan.decision!=="WAIT"&&plan.vetoes.length===0
    &&Boolean(plan.mainSetup||plan.stockExitAlert);
  async function save() {
    if(loading||!possible)return;
    setLoading(true);setError("");
    try {
      const response=await fetch("/api/market/signals",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({action:"SAVE",market:plan.market,symbol:plan.symbol}),
      });
      const json=await response.json() as {
        ok:boolean;message?:string;existing?:boolean;
        snapshot?:{plan:{referenceDate:string|null}};
      };
      if(!response.ok||!json.ok)throw Error(json.message??"Penyimpanan gagal.");
      setSaved(true);
    }catch(cause){
      setError(cause instanceof Error?cause.message:"Penyimpanan sinyal gagal.");
    }finally{setLoading(false);}
  }
  return (
    <div className="mt-4 rounded-xl border border-white/10 bg-white/[.025] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-100">Pantau rencana teknikal ini</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            Simpan sinyal ke akun Supabase agar dapat dievaluasi pada candle EOD berikutnya.
            Tombol Simpan mengambil ulang data EODHD di server untuk mencegah harga palsu.
            Tidak ada order, notifikasi otomatis, atau pelacakan harga real-time.
          </p>
        </div>
        {saved?(
          <Link href="/workspace/history"
            className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/30 px-4 py-2 text-sm font-semibold text-cyan-200">
            <CheckCircle2 size={16}/> Lihat sinyal tersimpan
          </Link>
        ):(
          <button type="button" className="work-button"
            disabled={!possible||loading} onClick={()=>void save()}>
            {loading?<LoaderCircle size={16} className="animate-spin"/>:
              <BookmarkPlus size={16}/>}
            {loading?"Memverifikasi EOD…":"Simpan sinyal"}
          </button>
        )}
      </div>
      {!possible&&(
        <p className="mt-3 text-xs text-amber-200">
          Hanya rekomendasi BUY/SELL yang lolos QC dapat disimpan; WAIT tidak diterbitkan sebagai sinyal aktif.
        </p>
      )}
      {error&&<p role="alert" className="mt-3 text-xs text-rose-200">{error}</p>}
      {saved&&<p role="status" className="mt-3 text-xs text-cyan-200">
        Snapshot tersimpan secara privat. Status TP/SL tetap belum diketahui sampai Anda memeriksa candle EOD berikutnya.
      </p>}
    </div>
  );
}
