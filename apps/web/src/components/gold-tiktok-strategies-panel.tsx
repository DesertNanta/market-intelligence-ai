"use client";
import type {HfmMt5Snapshot} from "@/lib/hfm-mt5-bridge";
import {assessGoldTikTokStrategies} from "@/lib/gold-tiktok-strategies";
const fmt=(n:number|null)=>n===null?"—":n.toLocaleString("en-US",{
  minimumFractionDigits:2,maximumFractionDigits:4,
});
export function GoldTikTokStrategiesPanel({snapshot,ready,newsClear,nowMs}:{
  snapshot:HfmMt5Snapshot|null|undefined;ready:boolean;
  newsClear:boolean;nowMs:number;
}){
  const results=assessGoldTikTokStrategies(snapshot,ready,newsClear,
    new Date(nowMs>0?nowMs:0));
  const watchers=results.filter(r=>r.status!=="WAIT").length;
  return <details className="mt-4 rounded-xl border border-white/10 p-4"
    aria-label="Riset enam strategi TikTok Gold">
    <summary className="cursor-pointer text-sm font-semibold text-cyan-200">
      6 strategi TikTok Gold · {watchers} watch · riset saja
    </summary>
    <p className="mt-2 text-xs text-slate-400">
      Hasil pembacaan video @tradebydata.id; WATCH bukan rekomendasi final,
      order nyata, atau hasil backtest tervalidasi. News guard tetap berlaku.
      SMA20/60 dipakai sebagai filter tren saja: tidak menjalankan sistem video
      yang selalu membuka posisi tanpa SL/TP.
    </p>
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      {results.map(r=><div key={r.id} className="rounded-lg border border-white/10 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <a href={r.url} target="_blank" rel="noopener noreferrer"
            className="text-xs font-semibold text-cyan-200 underline">{r.title}</a>
          <span className={"text-xs font-bold "+(r.status==="WAIT"?"text-amber-200":
            r.status==="BUY_WATCH"?"text-emerald-200":
              r.status==="SELL_WATCH"?"text-rose-200":"text-cyan-200")}>
            {r.status.replaceAll("_"," ")}
          </span>
        </div>
        <p className="mt-2 text-xs leading-5 text-slate-300">{r.reason}</p>
        {r.status!=="WAIT"&&<div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
          <div><p className="text-slate-400">BUY / SL / TP</p>
            <p className="text-slate-100">{fmt(r.buy)} / {fmt(r.slBuy)} / {fmt(r.tpBuy)}</p>
          </div>
          <div><p className="text-slate-400">SELL / SL / TP</p>
            <p className="text-slate-100">{fmt(r.sell)} / {fmt(r.slSell)} / {fmt(r.tpSell)}</p>
          </div>
        </div>}
      </div>)}
    </div>
    <p className="mt-3 text-[11px] leading-5 text-slate-500">
      V1 tidak melacak fill, order OCO, posisi aktif, satu trade/hari,
      exit waktu, atau sesi cadangan New York; semua perlu jurnal dan backtest
      independen. Offset prototipe adalah tick MT5, bukan otomatis 1 pip.
      Tidak ada transaksi maupun perubahan strategi HFM V2-A.
    </p>
  </details>;
}
