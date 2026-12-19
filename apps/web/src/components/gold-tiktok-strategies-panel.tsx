"use client";
import type {HfmMt5Snapshot} from "@/lib/hfm-mt5-bridge";
import {assessGoldTikTokStrategies} from "@/lib/gold-tiktok-strategies";
import {assessGoldMultiStrategyDecision} from "@/lib/gold-multi-strategy-decision";
const fmt=(n:number|null)=>n===null?"—":n.toLocaleString("en-US",{
  minimumFractionDigits:2,maximumFractionDigits:4,
});
export function GoldTikTokStrategiesPanel({snapshot,ready,newsClear,nowMs}:{
  snapshot:HfmMt5Snapshot|null|undefined;ready:boolean;
  newsClear:boolean;nowMs:number;
}){
  const now=new Date(nowMs>0?nowMs:0);
  const results=assessGoldTikTokStrategies(snapshot,ready,newsClear,now);
  const decision=assessGoldMultiStrategyDecision(results,snapshot,ready,newsClear,now);
  const watchers=results.filter(r=>r.status!=="WAIT").length;
  const summary=decision.summary==="DUAL_WATCH"?"DUA ARAH":
    decision.summary==="BUY_WATCH"?"BUY WATCH":
      decision.summary==="SELL_WATCH"?"SELL WATCH":"WAIT";
  const emphasis=decision.summary==="BUY_WATCH"?"text-emerald-200":
    decision.summary==="SELL_WATCH"?"text-rose-200":"text-amber-200";
  return <section className="mt-4 space-y-3" aria-label="Multi-Strategy XAUUSD research dashboard">
    <div className="rounded-xl border border-cyan-300/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">
          Multi-Strategy Opportunity Desk · 6 strategi
        </h3>
        <span className="text-[11px] text-slate-400">HFM XAUUSDc · READ ONLY</span>
      </div>
      <p className={"mt-2 text-2xl font-bold "+emphasis}>{summary}</p>
      <p className="mt-1 text-xs leading-5 text-slate-300">{decision.reason}</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-white/10 p-2">
          <p className="text-[11px] text-slate-400">Setup terpantau</p>
          <p className="text-base font-semibold text-white">{decision.observedStrategies}</p>
        </div>
        <div className="rounded-lg border border-white/10 p-2">
          <p className="text-[11px] text-slate-400">BUY / SELL kandidat</p>
          <p className="text-base font-semibold text-white">
            {decision.buyCount} / {decision.sellCount}
          </p>
        </div>
        <div className="rounded-lg border border-white/10 p-2">
          <p className="text-[11px] text-slate-400">Keputusan entry final</p>
          <p className="text-base font-semibold text-amber-200">WAIT</p>
        </div>
      </div>
      {decision.primary&&<div className="mt-3 rounded-lg border border-white/10 p-3">
        <p className="text-xs font-semibold text-cyan-200">
          Kandidat pola tertutup · {decision.primary.title}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Risk/reward teoritis {decision.primary.rewardRisk??"—"}R ·
          spread {decision.primary.spreadPctOfRisk??"—"}% dari risiko awal.
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
          {([
            ["ENTRY",decision.primary.entry],
            ["STOP LOSS",decision.primary.stopLoss],
            ["TAKE PROFIT",decision.primary.takeProfit],
          ] as [string,number|null][]).map(([key,val])=>
            <div key={key}>
              <p className="text-slate-400">{key}</p>
              <p className="font-semibold text-slate-100">{fmt(val)}</p>
            </div>)}
        </div>
      </div>}
      <p className="mt-3 text-[11px] leading-5 text-amber-100">
        WATCH adalah kandidat penelitian, bukan rekomendasi entry siap pakai.
        Belum ada bukti edge holdout keenam strategi, belum ada konfirmasi
        posisi/order dan tidak ada transaksi otomatis.
      </p>
    </div>
    <details className="rounded-xl border border-white/10 p-4"
      aria-label="Riset enam strategi TikTok Gold">
      <summary className="cursor-pointer text-sm font-semibold text-cyan-200">
        6 strategi TikTok Gold · {watchers} watch · detail dan validasi risiko
      </summary>
      <p className="mt-2 text-xs text-slate-400">
        Data video @tradebydata.id belum menjadi hasil backtest terverifikasi.
        SMA20/60 hanya filter tren; tidak menjalankan always-in-market tanpa SL/TP.
      </p>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {results.map(r=>{
          const sides=decision.opportunities.filter(x=>x.strategyId===r.id);
          return <div key={r.id} className="rounded-lg border border-white/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <a href={r.url} target="_blank" rel="noopener noreferrer"
                className="text-xs font-semibold text-cyan-200 underline">{r.title}</a>
              <span className={"text-xs font-bold "+(r.status==="WAIT"?
                "text-amber-200":r.status==="BUY_WATCH"?"text-emerald-200":
                  r.status==="SELL_WATCH"?"text-rose-200":"text-cyan-200")}>
                {r.status.replaceAll("_"," ")}
              </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-300">{r.reason}</p>
            {r.status!=="WAIT"&&<div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
              <div><p className="text-slate-400">BUY / SL / TP</p>
                <p className="text-slate-100">{fmt(r.buy)} / {fmt(r.slBuy)} / {fmt(r.tpBuy)}</p></div>
              <div><p className="text-slate-400">SELL / SL / TP</p>
                <p className="text-slate-100">{fmt(r.sell)} / {fmt(r.slSell)} / {fmt(r.tpSell)}</p></div>
            </div>}
            {sides.some(x=>x.blockers.length>0)&&<p className="mt-2 text-[11px] text-amber-200">
              Risiko: {sides.flatMap(x=>x.blockers).join(" · ")}
            </p>}
          </div>;
        })}
      </div>
      <p className="mt-3 text-[11px] leading-5 text-slate-500">
        Belum melacak OCO, fill, posisi aktif, batas trade/hari atau exit
        berbasis jam. Offset watch adalah tick MT5, bukan otomatis pip video.
        Frozen HFM V2-A tetap tidak diubah.
      </p>
    </details>
  </section>;
}
