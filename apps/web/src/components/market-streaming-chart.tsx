"use client";

import { useEffect,useRef } from "react";
import { ExternalLink,Radio,ShieldAlert } from "lucide-react";

import { tradingViewSymbol,type MarketWidgetMarket } from "@/lib/market-widget-symbol";

/**
 * Official TradingView Advanced Chart widget, separate from our EODHD data.
 * Widget exchange data may be real-time, delayed or unavailable depending on
 * TradingView licensing. Never label the quotes themselves as guaranteed live.
 */
export function MarketStreamingChart({
  market,symbol,height=515,
}:{market:MarketWidgetMarket;symbol:string;height?:number}) {
  const root=useRef<HTMLDivElement>(null);
  const tvSymbol=tradingViewSymbol(market,symbol);
  useEffect(()=>{
    const holder=root.current;
    if(!holder||!tvSymbol)return;
    // React Strict Mode replays effects during development. Schedule third-party
    // script injection in the next task, so the cleanup of a replayed effect
    // cancels it before TradingView can bind to a soon-to-be-detached iframe.
    const timer=window.setTimeout(()=>{
      if(!holder.isConnected)return;
      holder.replaceChildren();
      const outer=document.createElement("div");
      outer.className="tradingview-widget-container";
      outer.style.height="100%";
      outer.style.width="100%";
      const widget=document.createElement("div");
      widget.className="tradingview-widget-container__widget";
      widget.style.height="calc(100% - 28px)";
      widget.style.width="100%";
      outer.append(widget);
      const script=document.createElement("script");
      script.type="text/javascript";
      script.src="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
      script.async=true;
      script.text=JSON.stringify({
        autosize:true,symbol:tvSymbol,interval:"15",timezone:"Asia/Jakarta",
        theme:"dark",style:"1",locale:"id",allow_symbol_change:false,
        save_image:false,hide_top_toolbar:false,hide_legend:false,
        calendar:false,studies:["STD;Volume"],
        support_host:"https://www.tradingview.com",
      });
      outer.append(script);
      holder.append(outer);
    },0);
    return ()=>{
      window.clearTimeout(timer);
      holder.replaceChildren();
    };
  },[tvSymbol]);
  if(!tvSymbol)return (
    <p className="rounded-xl border border-rose-400/20 p-4 text-sm text-rose-200">
      Simbol chart tidak valid. Widget tidak dimuat.
    </p>
  );
  const url="https://www.tradingview.com/chart/?symbol="+encodeURIComponent(tvSymbol);
  return (
    <section className="work-card overflow-hidden" aria-label={"Chart TradingView "+tvSymbol}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-5">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-white">
            <Radio size={18} className="text-cyan-200"/>
            Chart interaktif TradingView · {tvSymbol}
          </h3>
          <p className="mt-2 text-xs leading-5 text-slate-400">
            Grafik pihak ketiga dengan timeframe dan candlestick interaktif.
            Status real-time/delayed bergantung pada hak data bursa dan broker TradingView.
            Harga chart dapat berbeda dengan candle EODHD yang dipakai menghasilkan rekomendasi.
          </p>
        </div>
        <a href={url} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-200 underline">
          Buka di TradingView <ExternalLink size={14}/>
        </a>
      </div>
      <div className="relative w-full" style={{height}}>
        <div ref={root} className="h-full w-full"/>
      </div>
      <div className="flex items-start gap-2 border-t border-amber-400/15 p-4 text-xs leading-5 text-amber-100">
        <ShieldAlert size={15} className="mt-0.5 shrink-0"/>
        Ini bukan feed transaksi broker aplikasi. Jika chart tidak muncul akibat pembatasan wilayah,
        jaringan, simbol, atau izin data, gunakan tautan TradingView; jangan menafsirkan
        chart kosong sebagai kondisi pasar tutup. Widget TradingView bisa memakai data tertunda.
      </div>
    </section>
  );
}
