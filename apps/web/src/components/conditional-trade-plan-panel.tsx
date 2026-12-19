"use client";

import { ArrowDownRight, ArrowUpRight, ShieldAlert, Target } from "lucide-react";
import type { ConditionalTradePlan, EodTradeSetup } from "@/lib/conditional-trade-plan";
import { SaveSignalButton } from "@/components/save-signal-button";

const currency = (value: number | null, market: ConditionalTradePlan["market"]) =>
  value === null ? "–" : (market === "IDX" ? "Rp" : "$") +
    value.toLocaleString(market === "IDX" ? "id-ID" : "en-US", {
      maximumFractionDigits: market === "IDX" ? 2 : 3,
      minimumFractionDigits: market === "IDX" ? 0 : 2,
    });

function Levels({ setup, secondary = false }: { setup: EodTradeSetup; secondary?: boolean }) {
  return (
    <div className={"rounded-xl border p-4 " +
      (secondary ? "border-white/10 bg-white/[.02]" : "border-cyan-400/25 bg-cyan-400/[.04]")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          {setup.direction === "SELL" ?
            <ArrowDownRight size={16} className="text-rose-300"/> :
            <ArrowUpRight size={16} className="text-cyan-300"/>}
          {setup.direction === "SELL" ? "Setup SELL / short bersyarat" : "Setup BUY / long bersyarat"}
        </div>
        <span className="text-xs text-amber-200">
          {secondary ? "PEMANTAUAN · BUKAN REKOMENDASI UTAMA" : "BELUM TERPICU · BUTUH KONFIRMASI"}
        </span>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Entry trigger",setup.entry],
          ["Stop loss",setup.stopLoss],
          ["Take profit 1 · "+setup.rewardRisk1.toLocaleString("id-ID",{maximumFractionDigits:2})+"R",setup.takeProfit1],
          ["Take profit 2 · "+setup.rewardRisk2.toLocaleString("id-ID",{maximumFractionDigits:2})+"R",setup.takeProfit2],
        ].map(([name, price])=>(
          <div key={String(name)} className="rounded-lg border border-white/10 bg-slate-950/20 p-3">
            <p className="text-xs text-slate-400">{String(name)}</p>
            <p className="mt-2 text-lg font-semibold text-white">
              {currency(price as number,setup.market)}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs leading-6 text-slate-300">{setup.activation}</p>
      <p className="mt-1 text-xs leading-6 text-slate-500">
        Risk/unit: {currency(setup.riskPerUnit,setup.market)} · bukan harga bid/ask broker;
        level wajib dihitung ulang setelah candle EOD baru.
        {setup.tickSizeIDR !== null && (
          <span className="block text-cyan-200">
            Fraksi BEI Rp{setup.tickSizeIDR} berdasarkan kelompok harga penutupan sebelumnya.
            Harga sudah dibulatkan ke kelipatan tick, belum memeriksa batas ARA/ARB atau papan khusus.
          </span>
        )}
      </p>
    </div>
  );
}

export function ConditionalTradePlanPanel({ plan }: { plan: ConditionalTradePlan }) {
  return (
    <section className="work-card p-6" aria-label="Rekomendasi teknikal bersyarat dan level entry stop loss take profit">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Target size={18} className="text-cyan-300"/>
            {plan.market==="IDX"?"Alternatif breakout EOD · BUY / EXIT / WAIT":"Rekomendasi teknikal EOD · BUY / SELL / WAIT"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            {plan.symbol} · penutupan {plan.referenceDate ?? "belum tersedia"}
            {" "}({currency(plan.referenceClose,plan.market)}) · data harian historis EODHD.
          </p>
        </div>
        <span className={"rounded-lg border px-3 py-1 text-sm font-semibold " +
          (plan.decision === "BUY" ? "border-cyan-300/30 bg-cyan-300/10 text-cyan-200"
            : plan.decision === "SELL" ? "border-rose-300/30 bg-rose-300/10 text-rose-200"
              : "border-amber-300/30 bg-amber-300/10 text-amber-200")}>
          {plan.decision === "SELL" && plan.market === "IDX" ? "SELL / EXIT" : plan.decision} · KONDISIONAL
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-200">{plan.nextAction}</p>
      {plan.vetoes.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-400/25 bg-amber-400/[.05] p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-100">
            <ShieldAlert size={16}/> WAIT · Data perlu diperiksa
          </p>
          {plan.vetoes.map((reason,i)=>(
            <p key={i} className="mt-2 text-xs leading-6 text-slate-300">{reason}</p>
          ))}
          <p className="mt-2 text-xs text-amber-200">Entry dan TP tidak diterbitkan saat veto data aktif.</p>
        </div>
      )}

      {plan.mainSetup && (
        <div className="mt-4">
          <Levels setup={plan.mainSetup}/>
        </div>
      )}
      {plan.stockExitAlert && (
        <div className="mt-4 rounded-xl border border-rose-300/25 bg-rose-300/[.04] p-4">
          <p className="text-sm font-semibold text-rose-200">
            Level pertimbangan SELL / keluar dari saham milik sendiri
          </p>
          <p className="mt-2 text-2xl font-bold text-white">
            Di bawah {currency(plan.stockExitAlert.belowPrice, "IDX")}
          </p>
          <p className="mt-2 text-xs leading-6 text-slate-300">
            {plan.stockExitAlert.explanation}
          </p>
        </div>
      )}

      {!plan.vetoes.length && plan.market === "XAUUSD" && plan.sellWatch
        && plan.mainSetup?.direction !== "SELL" && (
        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold text-slate-300">
            Skenario alternatif SELL XAUUSD (hanya pemantauan)
          </p>
          <Levels setup={plan.sellWatch} secondary/>
        </div>
      )}
      {!plan.vetoes.length && plan.buyWatch && plan.mainSetup?.direction !== "BUY" && (
        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold text-slate-300">
            Skenario alternatif BUY (hanya pemantauan)
          </p>
          <Levels setup={plan.buyWatch} secondary/>
        </div>
      )}
      {plan.rationale.length > 0 && (
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[.025] p-4">
          <h3 className="text-sm font-semibold text-slate-200">Dasar indikator yang dapat diaudit</h3>
          {plan.rationale.map((reason,i)=>(
            <p key={i} className="mt-2 text-xs leading-6 text-slate-400">{reason}</p>
          ))}
        </div>
      )}
      <SaveSignalButton key={plan.symbol+"-"+plan.referenceDate+"-"+plan.referenceClose} plan={plan}/>
      <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[.03] p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-amber-100">
          <ShieldAlert size={16}/> Wajib verifikasi sebelum eksekusi
        </p>
        {plan.cautions.map((item,i)=>(
          <p key={i} className="mt-2 text-xs leading-6 text-slate-400">{item}</p>
        ))}
        <p className="mt-3 text-xs font-semibold text-amber-200">
          Tidak membuka order, tidak mengirim alert otomatis dan tidak mengklaim harga live.
          Saat pasar bergerak, level bisa kedaluwarsa atau tidak pernah tersentuh.
        </p>
      </div>
    </section>
  );
}
