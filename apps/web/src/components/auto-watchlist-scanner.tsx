"use client";

import { useState } from "react";
import Link from "next/link";
import { Radar,LoaderCircle,ShieldAlert,ArrowRight } from "lucide-react";
import type { WatchlistAutoScanSummary } from "@/lib/watchlist-auto-scanner";

type ScanRow=
  | {ok:true;symbol:string;summary:WatchlistAutoScanSummary}
  | {ok:false;symbol:string;code:string;message:string};
type ScanResponse={
  ok:boolean;scannedAt?:string;rows?:ScanRow[];
  message?:string;notes?:string[];maxPerClick?:number;
};
const number=(value:number|null,digits=2)=>value===null?"–":
  value.toLocaleString("id-ID",{maximumFractionDigits:digits});
const rupiah=(value:number|null)=>value===null?"–":"Rp"+number(value,0);

export function AutoWatchlistScanner() {
  const [loading,setLoading]=useState(false);
  const [data,setData]=useState<ScanResponse|null>(null);
  const [error,setError]=useState("");
  async function run() {
    if(loading)return;
    setLoading(true);setError("");setData(null);
    try{
      const response=await fetch("/api/market/scan-watchlist",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{Accept:"application/json"},
      });
      const parsed=await response.json() as ScanResponse;
      if(!response.ok||!parsed.ok)throw Error(parsed.message??"Pemindaian gagal.");
      setData(parsed);
    }catch(cause){setError(cause instanceof Error?cause.message:"Pemindaian gagal.");}
    finally{setLoading(false);}
  }
  return (
    <section className="work-card p-6" aria-label="Scanner otomatis EODHD dari watchlist tanpa CSV">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Radar size={19} className="text-cyan-300"/>
            Scanner otomatis watchlist · tanpa CSV
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Sekali klik untuk memindai <strong>maksimal 5 saham BEI dari watchlist pribadimu</strong>
            menggunakan EODHD asli. Ringkasan berisi close, EMA20/EMA50, RSI14, RVOL20,
            kualitas data, dan bias BUY/SELL/WAIT dengan level harga bersyarat.
          </p>
        </div>
        <button type="button" disabled={loading} onClick={()=>void run()} className="work-button">
          {loading?<LoaderCircle size={16} className="animate-spin"/>:<Radar size={16}/>}
          {loading?"Memindai watchlist…":"Scan watchlist (maks. 5)"}
        </button>
      </div>
      <p className="mt-3 flex items-start gap-2 text-xs leading-6 text-amber-100">
        <ShieldAlert size={15} className="mt-1 shrink-0"/>
        Pemindaian hanya dilakukan saat tombol ditekan, tanpa refresh atau order otomatis.
        Per saham ada satu permintaan histori EODHD yang mungkin menggunakan kuota API.
        Harga historis bukan quote live, dan SELL saham hanya berarti pertimbangan EXIT.
      </p>
      {error&&<p role="alert" className="mt-3 rounded-lg border border-rose-400/20 p-3 text-sm text-rose-200">{error}</p>}
      {data&&(
        <>
          <p role="status" className="mt-4 text-xs text-slate-400">
            {data.scannedAt?"Terakhir dipindai "+new Date(data.scannedAt).toLocaleString("id-ID"):""}
            {" "}· {(data.rows??[]).filter(row=>row.ok).length} dari {data.rows?.length??0} saham berhasil.
          </p>
          {data.rows?.length===0?(
            <div className="mt-4 rounded-xl border border-dashed border-white/15 p-4 text-sm text-slate-300">
              {data.message??"Belum ada ticker saham."}{" "}
              <Link href="/workspace/watchlist" className="font-semibold text-cyan-200 underline">
                Tambahkan ke watchlist
              </Link>.
            </div>
          ):(
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="p-3">Saham / tanggal EOD</th>
                    <th className="p-3">Close</th>
                    <th className="p-3">EMA20 / EMA50</th>
                    <th className="p-3">RSI14 / RVOL20</th>
                    <th className="p-3">Bias</th>
                    <th className="p-3">Entry / TP1</th>
                    <th className="p-3">Kualitas data</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows?.map(row=>row.ok?(
                    <tr key={row.symbol} className="border-b border-white/5 align-top text-slate-300">
                      <td className="p-3 font-semibold text-white">
                        {row.symbol}<span className="mt-1 block font-normal text-slate-500">
                          {row.summary.lastTradingDate}
                        </span>
                      </td>
                      <td className="p-3">
                        {rupiah(row.summary.close)}
                        <span className="mt-1 block text-slate-400">
                          {row.summary.changePercent>0?"+":""}{number(row.summary.changePercent)}%
                        </span>
                      </td>
                      <td className="p-3">{number(row.summary.ema20)} / {number(row.summary.ema50)}</td>
                      <td className="p-3">{number(row.summary.rsi14)} / {number(row.summary.relativeVolume20)}</td>
                      <td className={"p-3 font-semibold "+(
                        row.summary.decision==="BUY"?"text-cyan-200":
                          row.summary.decision==="SELL"?"text-rose-200":"text-amber-200")}>
                        {row.summary.decision==="SELL"?"SELL / EXIT":row.summary.decision}
                        <span className="mt-1 block text-xs font-normal text-slate-500">
                          Bersyarat, belum terpicu
                        </span>
                      </td>
                      <td className="p-3">
                        {rupiah(row.summary.entry)}
                        {" / "}{rupiah(row.summary.takeProfit1)}
                        {row.summary.stockExitOnly&&(
                          <span className="mt-1 block text-slate-500">Exit saja; tanpa TP short</span>
                        )}
                      </td>
                      <td className="p-3">
                        {row.summary.recentQuality==="NO_FLAGS"?"QC 30 sesi bersih":"REVIEW"}
                        {row.summary.staleByCalendarDays&&(
                          <span className="mt-1 block text-amber-200">EOD lama</span>
                        )}
                        {row.summary.olderQualityFlags>0&&(
                          <span className="mt-1 block text-slate-500">
                            {row.summary.olderQualityFlags} temuan historis lama
                          </span>
                        )}
                      </td>
                    </tr>
                  ):(
                    <tr key={row.symbol} className="border-b border-white/5 text-amber-200">
                      <td className="p-3 font-semibold">{row.symbol}</td>
                      <td className="p-3" colSpan={6}>
                        {row.code}: {row.message} · Tanpa data rekayasa.
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-xs leading-6 text-slate-500">
                Status adalah penyaringan teknikal EOD, bukan keputusan portfolio, hasil backtest,
                atau rekomendasi jaminan profit. Saham yang tidak muncul dapat dipindai pada klik berikutnya
                setelah urutan watchlist diubah.
              </p>
            </div>
          )}
        </>
      )}
      <Link href="/workspace/watchlist" className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-cyan-200">
        Kelola daftar pemindaian <ArrowRight size={14}/>
      </Link>
    </section>
  );
}
