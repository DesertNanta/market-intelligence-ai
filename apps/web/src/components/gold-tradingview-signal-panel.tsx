"use client";

import { useEffect,useRef,useState } from "react";
import { ArrowUpDown,ExternalLink,ShieldAlert } from "lucide-react";
import {
  goldWidgetIntervals,goldTechnicalSymbol,goldTechnicalWidgetScript,
  technicalGoldWidgetOptions,type GoldWidgetInterval,
} from "@/lib/gold-technical-widget";

/**
 * Independent TradingView technical ratings are displayed inside the
 * provider-controlled widget. Do not extract/guess a rating or price from
 * an iframe, or portray this as our own tested EODHD strategy.
 */
export function GoldTradingViewSignalPanel(){
  const root=useRef<HTMLDivElement>(null);
  const [interval,setInterval]=useState<GoldWidgetInterval>("1h");
  const [scriptFailed,setScriptFailed]=useState(false);
  useEffect(()=>{
    const holder=root.current;
    if(!holder)return;
    holder.replaceChildren();
    const shell=document.createElement("div");
    shell.className="tradingview-widget-container";
    shell.style.height="100%";
    shell.style.width="100%";
    const widget=document.createElement("div");
    widget.className="tradingview-widget-container__widget";
    widget.style.height="100%";
    widget.style.width="100%";
    shell.append(widget);
    const script=document.createElement("script");
    script.async=true;
    script.type="text/javascript";
    script.src=goldTechnicalWidgetScript;
    script.text=JSON.stringify(technicalGoldWidgetOptions(interval));
    script.onerror=()=>setScriptFailed(true);
    shell.append(script);
    holder.append(shell);
    return ()=>{script.onerror=null;holder.replaceChildren();};
  },[interval]);
  return (
    <section className="work-card p-6" aria-label="TradingView technical recommendation for spot gold">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h2 className="flex items-center gap-2 text-xl font-semibold text-white">
            <ArrowUpDown size={20} className="text-cyan-200"/>
            Rekomendasi BUY / SELL XAUUSD · TradingView
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Penilaian teknikal independen untuk <strong>{goldTechnicalSymbol}</strong>
            {" "}dari oscillator dan moving average TradingView.
            Widget dapat menampilkan <strong>Strong Buy, Buy, Neutral, Sell, atau Strong Sell</strong>.
            Tidak memerlukan CSV maupun akses Forex EODHD.
          </p>
        </div>
        <a
          href="https://www.tradingview.com/symbols/XAUUSD/technicals/"
          target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-200 underline">
          Buka technicals TradingView <ExternalLink size={14}/>
        </a>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2" aria-label="Timeframe rekomendasi TradingView">
        {goldWidgetIntervals.map(option=>(
          <button type="button" key={option.value}
            className={"rounded-lg border px-4 py-2 text-xs font-semibold "+
              (interval===option.value
                ?"border-cyan-300/40 bg-cyan-300/10 text-cyan-200"
                :"border-white/10 text-slate-300")}
            aria-pressed={interval===option.value}
            onClick={()=>{
              setScriptFailed(false);
              setInterval(option.value);
            }}>
            {option.label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-400">
        Timeframe dipilih: {goldWidgetIntervals.find(x=>x.value===interval)?.label}.
        Lihat rating BUY/SELL langsung di dalam widget. Widget dapat memuat
        harga tertunda sesuai hak data TradingView.
      </p>
      {scriptFailed&&(
        <p role="alert" className="mt-3 text-sm text-amber-100">
          Widget TradingView gagal dimuat di browser ini. Gunakan tautan
          Technicals di atas; aplikasi tidak akan mengarang hasilnya.
        </p>
      )}
      <div className="mt-4 overflow-hidden rounded-xl border border-white/10"
        style={{height:440}}>
        <div ref={root} className="h-full w-full"/>
      </div>
      <p className="mt-4 flex items-start gap-2 text-xs leading-6 text-amber-100">
        <ShieldAlert size={16} className="mt-1 shrink-0"/>
        Ini adalah penilaian TradingView, BUKAN output mesin EODHD Market Intelligence AI.
        Widget tidak mengirim rating atau harga ke server aplikasi.
        Rating 15 menit dapat berbeda dari 1 jam, 4 jam dan harian.
        Tanpa data harga valid terpisah, aplikasi tidak boleh menerbitkan
        angka Entry/SL/TP seolah-olah berasal dari rating widget.
      </p>
    </section>
  );
}
