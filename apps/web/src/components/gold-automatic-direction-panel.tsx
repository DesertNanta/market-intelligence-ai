"use client";

import { ShieldAlert,TrendingDown,TrendingUp,Clock3 } from "lucide-react";
import type { ConditionalTradePlan } from "@/lib/conditional-trade-plan";
import type { OfficialMacroCalendar } from "@/lib/official-macro-calendar";

const price=(n:number|null)=>n===null?"–":"$"+
  n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:3});
export function GoldAutomaticDirectionPanel({
  plan,calendar,macroLoading,
}:{
  plan:ConditionalTradePlan;
  calendar:OfficialMacroCalendar|null;
  macroLoading:boolean;
}){
  const hasPlan=plan.decision!=="WAIT"&&plan.mainSetup!==null&&plan.vetoes.length===0;
  const macroCleared=calendar?.status==="AVAILABLE"&&calendar.risk==="MONITOR"&&!macroLoading;
  const direction=hasPlan?plan.decision:"WAIT";
  const setup=hasPlan?plan.mainSetup:null;
  return (
    <div className="rounded-xl border border-white/15 bg-slate-950/20 p-5"
      aria-label="Ringkasan sinyal teknikal otomatis Gold EODHD">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            MARKET INTELLIGENCE AI · XAUUSD EOD
          </p>
          <h3 className="mt-2 flex items-center gap-2 text-lg font-semibold text-white">
            {direction==="BUY"?<TrendingUp size={20} className="text-cyan-200"/>:
              direction==="SELL"?<TrendingDown size={20} className="text-rose-200"/>:
                <Clock3 size={20} className="text-amber-200"/>}
            Bias teknikal otomatis:{" "}
            <span className={direction==="BUY"?"text-cyan-200":
              direction==="SELL"?"text-rose-200":"text-amber-200"}>{direction}</span>
          </h3>
        </div>
        <span className={"h-fit rounded-lg border px-3 py-2 text-xs font-semibold "+
          (macroCleared?"border-amber-400/20 text-amber-100":
            "border-rose-400/20 text-rose-200")}>
          {macroCleared?"MENUNGGU KONFIRMASI BROKER":"EKSEKUSI DITAHAN"}
        </span>
      </div>
      <p className="mt-2 text-xs leading-6 text-slate-400">
        Referensi {plan.referenceDate??"belum tersedia"} · close {price(plan.referenceClose)}
        {" "}USD/troy oz · candle historis EODHD, bukan harga broker live.
      </p>
      {setup&&(
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Entry trigger",setup.entry],
            ["Stop loss",setup.stopLoss],
            ["Take profit 1",setup.takeProfit1],
            ["Take profit 2",setup.takeProfit2],
          ].map(([label,n])=>(
            <div key={String(label)} className="rounded-lg border border-white/10 p-3">
              <p className="text-xs text-slate-400">{label}</p>
              <p className="mt-1 text-lg font-semibold text-slate-100">{price(n as number)}</p>
            </div>
          ))}
        </div>
      )}
      {!setup&&(
        <p className="mt-3 text-sm text-amber-100">
          {plan.vetoes.length
            ? "Data atau kualitas historis tidak lolos: "+plan.vetoes.join(" ")
            : "EMA/RSI belum searah. BUY/SELL tidak dipaksakan, tetapi level pemantauan tersedia di bagian bawah bila dihitung."}
        </p>
      )}
      <p className="mt-3 flex items-start gap-2 text-xs leading-6 text-amber-100">
        <ShieldAlert size={16} className="mt-1 shrink-0"/>
        {calendar?.risk==="BLACKOUT"
          ?"Ada blackout jadwal resmi CPI/NFP/PPI/FOMC: jangan gunakan bias teknikal sebagai izin membuka posisi."
          :!macroCleared
            ?"Kalender belum lengkap, gagal, atau masih diperiksa. Entry belum memenuhi veto makro."
            :"Belum ada validasi bid/ask broker, spread, margin dan urutan breakout. Bias BUY/SELL hanya skenario EOD bersyarat."}
      </p>
    </div>
  );
}
