"use client";
import type {HfmMt5Snapshot} from "@/lib/hfm-mt5-bridge";
import {buildGoldEntryZoneRadar,type RadarStage} from "@/lib/hfm-entry-zone-radar";
const number=(n:number)=>n.toLocaleString("en-US",{
  minimumFractionDigits:2,maximumFractionDigits:3,
});
const statuses:Record<RadarStage,string>={
  WAIT_PULLBACK:"MENUNGGU PULLBACK",WAIT_BREAKOUT:"MENUNGGU BREAKOUT",
  AT_ZONE:"HARGA DI ZONA · BELUM KONFIRMASI",
  PASSED:"TERLEWAT",TOO_FAR:"MASIH JAUH",RISK_BLOCKED:"RISIKO TIDAK LAYAK",
};
export function HfmEntryZoneRadarPanel({snapshot,nowMs,newsClear}:{
  snapshot:HfmMt5Snapshot|null|undefined;nowMs:number;newsClear:boolean;
}){
  const now=new Date(nowMs>0?nowMs:0);
  const radar=buildGoldEntryZoneRadar(snapshot,newsClear,now);
  const quote=radar.bid!==null&&radar.ask!==null;
  return <section className="mt-4 rounded-xl border border-cyan-400/20 p-4"
    aria-label="XAUUSDc Entry Zone Radar read-only">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-cyan-200">
          XAUUSDc · ENTRY ZONE RADAR
        </p>
        <h3 className="mt-1 text-base font-semibold text-slate-100">
          Zona pantau near-price · tanpa order otomatis
        </h3>
      </div>
      <span className={"work-tag "+(radar.phase==="WATCHING"?
        "text-cyan-200":"text-amber-200")}>
        {radar.phase==="WATCHING"?"3 ZONA RISET":radar.phase.replaceAll("_"," ")}
      </span>
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-[11px] text-slate-400">Bid / Ask broker</p>
        <p className="mt-1 text-sm font-semibold text-white">
          {quote?number(radar.bid!)+" / "+number(radar.ask!):"—"}
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-[11px] text-slate-400">Spread</p>
        <p className="mt-1 text-sm font-semibold text-slate-100">
          {radar.spread===null?"—":number(radar.spread)+" USD"}
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-[11px] text-slate-400">Bias H1 / M15</p>
        <p className={"mt-1 text-sm font-semibold "+(
          radar.bias==="BULLISH"?"text-emerald-200":
            radar.bias==="BEARISH"?"text-rose-200":"text-amber-200")}>
          {radar.bias==="BULLISH"?"BUY · pantau":
            radar.bias==="BEARISH"?"SELL · pantau":radar.bias}
        </p>
      </div>
      <div className="rounded-lg border border-white/10 p-3">
        <p className="text-[11px] text-slate-400">Keputusan entry final</p>
        <p className="mt-1 text-sm font-bold text-amber-200">WAIT</p>
      </div>
    </div>
    <p className="mt-3 text-xs leading-5 text-slate-300" role="status">{radar.reason}</p>
    {radar.quoteTime&&<p className="mt-1 text-[11px] text-slate-400">
      Kuotasi HFM: {new Date(radar.quoteTime).toLocaleTimeString("id-ID",{
        timeZone:"Asia/Makassar",hour:"2-digit",minute:"2-digit",second:"2-digit",
      })} WITA · zona hanya diperbarui setelah candle M5 selesai
    </p>}
    {radar.zones.length>0&&<div className="mt-4 grid gap-3 lg:grid-cols-3">
      {radar.zones.map(z=><article key={z.id}
        className="rounded-xl border border-white/10 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="text-xs font-semibold text-cyan-100">{z.label}</p>
          <span className={"text-[11px] font-semibold "+(
            z.stage==="WAIT_PULLBACK"||z.stage==="WAIT_BREAKOUT"?
              "text-cyan-200":z.stage==="AT_ZONE"?
                "text-amber-200":"text-slate-400")}>
            {statuses[z.stage]}
          </span>
        </div>
        <p className={"mt-3 text-xl font-bold "+(
          z.side==="BUY"?"text-emerald-200":"text-rose-200")}>
          {z.side} · {number(z.entryLow)} – {number(z.entryHigh)}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Jarak referensi {number(z.distanceUsd)} USD ·
          spread/risiko {z.spreadRiskPct.toFixed(1)}%
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div><p className="text-slate-400">SL / invalidation</p>
            <p className="font-semibold text-rose-200">{number(z.stopLoss)}</p>
          </div>
          <div><p className="text-slate-400">TP1 · 1R</p>
            <p className="font-semibold text-emerald-200">{number(z.tp1)}</p>
          </div>
          <div><p className="text-slate-400">TP2 · 1.5R</p>
            <p className="font-semibold text-emerald-200">{number(z.tp2)}</p>
          </div>
          <div><p className="text-slate-400">TP3 · 2R</p>
            <p className="font-semibold text-emerald-200">{number(z.tp3)}</p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-300">{z.reason}</p>
        <p className="mt-2 text-[11px] text-slate-500">
          Berakhir {new Date(z.expiresAt).toLocaleTimeString("id-ID",{
            timeZone:"Asia/Makassar",hour:"2-digit",minute:"2-digit",
          })} WITA · hanya pantauan
        </p>
      </article>)}
    </div>}
    <p className="mt-3 text-[11px] leading-5 text-amber-100">
      Tidak ada confidence/win rate fiktif. TP1–TP3 adalah skenario berbasis
      jarak risiko, bukan hasil backtest yang terbukti. Tiga strategi TikTok
      yang telah diuji lima tahun masih negatif dan tidak dipromosikan.
      Tidak ada BUY/SELL siap eksekusi atau order MT5 dari radar ini.
    </p>
  </section>;
}
