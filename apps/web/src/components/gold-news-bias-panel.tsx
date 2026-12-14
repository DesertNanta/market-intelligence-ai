"use client";

import type {UsMacroCalendar} from "@/lib/us-macro-high-impact";
import type {HfmMt5Bar} from "@/lib/hfm-mt5-bridge";
import {assessGoldNewsBias} from "@/lib/gold-news-bias";

type Trend="BULLISH"|"BEARISH"|"NEUTRAL";
export function GoldNewsBiasPanel({
  calendar,nowMs,quoteLive,h4Trend,h1Trend,m5Bars,spread,
}:{
  calendar:UsMacroCalendar|null;nowMs:number;quoteLive:boolean;
  h4Trend:Trend;h1Trend:Trend;m5Bars:HfmMt5Bar[]|null;spread:number|null;
}){
  const report=assessGoldNewsBias(calendar,{
    quoteLive,h4Trend,h1Trend,m5Bars,spread,
  },new Date(nowMs>0?nowMs:0));
  const event=report.event;
  const scheduled=event?(event.allDayEastern
    ?"Rapat FOMC (tanggal New York; jam pernyataan belum diverifikasi)"
    :new Date(event.atUTC).toLocaleString("id-ID",{
      timeZone:"Asia/Makassar",day:"numeric",month:"short",year:"numeric",
      hour:"2-digit",minute:"2-digit",
    })+" WITA"):null;
  return <section className="mt-4 rounded-xl border border-white/10 bg-slate-950/20 p-4"
    aria-label="Bias analisis berita berdampak tinggi untuk Gold">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold text-slate-100">Bias News Gold · XAUUSDc</h3>
        <p className="mt-1 text-xs text-slate-400">
          {event?event.kind+" · "+scheduled:"Kalender berita AS resmi"}
        </p>
      </div>
      <div className={"rounded-lg border px-3 py-2 text-lg font-bold "+
        (report.direction==="BUY"?"border-emerald-400/30 text-emerald-200":
          report.direction==="SELL"?"border-rose-400/30 text-rose-200":
          "border-amber-400/30 text-amber-200")}>
        {report.direction==="WAIT"?"WAIT":"BIAS "+report.direction}
      </div>
    </div>
    <p className="mt-3 text-xs leading-5 text-slate-300">{report.reason}</p>
    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
      <div className="rounded-lg border border-emerald-400/20 p-3">
        <p className="font-semibold text-emerald-200">Skenario BUY</p>
        <p className="mt-1 text-slate-300">{report.conditions.buy}</p>
      </div>
      <div className="rounded-lg border border-rose-400/20 p-3">
        <p className="font-semibold text-rose-200">Skenario SELL</p>
        <p className="mt-1 text-slate-300">{report.conditions.sell}</p>
      </div>
    </div>
    <details className="mt-3 border-t border-white/10 pt-3">
      <summary className="cursor-pointer text-xs font-medium text-cyan-200">
        Detail analisis news (opsional)
      </summary>
      <div className="mt-2 space-y-2 text-xs leading-5 text-slate-400">
        <p>Faktor pembalik: {report.conditions.keyRisk}</p>
        <p>Dasar bias: {report.basis==="BROKER_TREND"?"EMA/tren H4/H1 HFM sebelum rilis":
          report.basis==="CLOSED_M5_REACTION"?"Reaksi dua candle M5 selesai setelah berita":
          "belum ada bukti arah yang memadai"}.</p>
        <p>Forecast dan aktual: tidak tersedia sebagai angka konsensus terverifikasi dari kalender resmi.
          Analisis tidak mengarang forecast, hasil berita, atau probabilitas menang.</p>
        <p>Mode RESEARCH ONLY. BIAS tidak membuka pengaman blackout dan tidak membuat order.
          Periksa spread, harga terakhir, dan hasil rilis resmi sebelum keputusan manual.</p>
      </div>
    </details>
    <p className="mt-3 text-[11px] text-slate-500">
      Bias riset, bukan sinyal entry. Keputusan transaksi tetap di panel Gold dan hanya manual.
    </p>
  </section>;
}
