"use client";
import {ArrowDownRight,ArrowUpRight,ShieldAlert,Target} from "lucide-react";
import type {IdxDecisionBrief} from "@/lib/idx-decision-brief";

const rupiah=(n:number|null)=>{
  if(n===null||!Number.isFinite(n)||n<=0)return "—";
  return "Rp"+n.toLocaleString("id-ID",{maximumFractionDigits:2});
};
export function IdxDecisionBriefPanel({brief}:{brief:IdxDecisionBrief}){
  const main=brief.mainLevels;
  const watch=brief.watchOnlyLevels;
  const isBuy=brief.action==="WATCH_BUY"&&main!==null;
  const isExit=brief.action==="REVIEW_EXIT";
  const dataIssue=brief.condition==="DATA_PERLU_CEK";
  const indicatorClass=dataIssue?
    "border-amber-300/30 bg-amber-300/5 text-amber-100":
    brief.condition==="BAGUS_TEKNIKAL"?
      "border-emerald-300/30 bg-emerald-300/5 text-emerald-100":
      brief.condition==="BURUK_TEKNIKAL"?
        "border-rose-300/30 bg-rose-300/5 text-rose-100":
        "border-slate-300/20 bg-white/[.035] text-slate-100";
  const statusClass=isBuy?"border-cyan-300/30 text-cyan-100":
    isExit?"border-rose-300/30 text-rose-100":
      "border-amber-300/30 text-amber-100";
  return <section className="work-card overflow-hidden border-[#4b6659]"
    aria-label="Kesimpulan kondisi saham dan harga menunggu entry stop loss take profit">
    <div className="border-b border-white/10 bg-[#18312a] p-4 sm:p-5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#b6dfc4]">
        JAWABAN ANALISIS SAHAM · {brief.symbol}.JK
      </p>
      <h2 className="mt-1 text-xl font-bold text-white">Bagus atau buruk? Kapan menunggu dan entry?</h2>
      <p className="mt-1 text-xs leading-5 text-slate-300">
        Berdasarkan penutupan EODHD {brief.asOf}. Harga bukan kuotasi perdagangan live.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className={"rounded-xl border p-3 "+indicatorClass}>
          <p className="text-[11px] font-semibold uppercase opacity-80">Kondisi saham · teknikal</p>
          <p className="mt-1 text-lg font-bold">{brief.conditionLabel}</p>
          <p className="mt-2 text-xs leading-5">{brief.conditionReason}</p>
        </div>
        <div className={"rounded-xl border bg-white/[.025] p-3 "+statusClass}>
          <p className="text-[11px] font-semibold uppercase opacity-80">Keputusan saat ini</p>
          <p className="mt-1 text-lg font-bold">{brief.actionLabel}</p>
          <p className="mt-2 text-xs leading-5">{brief.actionReason}</p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-[#e0ede4]">
        <strong>Yang harus dilakukan:</strong> {brief.waitInstruction}
      </p>
    </div>
    <div className="p-4 sm:p-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Harga EOD",brief.referenceClose],
          [isExit?"Pemicu pemulihan":"Tunggu sampai",brief.waitAt],
          ["Entry BUY",isBuy?main.entry:null],
          ["Stop loss",isBuy?main.stopLoss:null],
          ["Take profit 1",isBuy?main.takeProfit1:null],
          ["Take profit 2",isBuy?main.takeProfit2:null],
        ].map(([label,n])=><div key={String(label)}
          className="min-w-0 rounded-lg border border-white/10 bg-white/[.025] p-3">
          <p className="text-[11px] text-slate-400">{label}</p>
          <p className="mt-2 break-words text-base font-bold tabular-nums text-white">
            {rupiah(n as number|null)}
          </p>
        </div>)}
      </div>
      {isBuy&&<p className="mt-3 text-xs leading-5 text-cyan-100">
        <ArrowUpRight size={14} className="mr-1 inline"/>
        Rencana BUY berupa breakout bersyarat pada sesi berikutnya, bukan
        beli di harga EOD atau perintah order. Risk/reward teoritis TP1
        {" "}{main.rewardRisk1.toFixed(2)}R, TP2 {main.rewardRisk2.toFixed(2)}R.
      </p>}
      {!isBuy&&<p className="mt-3 text-xs leading-5 text-amber-100">
        Tidak ada entry BUY aktif. Kolom Entry/SL/TP sengaja kosong karena
        belum memenuhi syarat; angka pemantauan di bawah bukan order.
      </p>}
      {isExit&&brief.exitBelow!==null&&<div
        className="mt-4 rounded-xl border border-rose-300/25 bg-rose-300/[.04] p-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-rose-100">
          <ArrowDownRight size={17}/> Level review untuk saham yang sudah dimiliki
        </p>
        <p className="mt-1 text-lg font-bold text-white">
          Pertimbangkan evaluasi posisi jika di bawah {rupiah(brief.exitBelow)}
        </p>
        <p className="mt-1 text-xs leading-5 text-slate-300">
          SELL di sini berarti meninjau keluar dari posisi, bukan membuka short
          saham BEI. Tidak ada TP untuk SELL/exit yang belum dikonfirmasi.
        </p>
      </div>}
      {watch&&!dataIssue&&<details className="mt-4 rounded-xl border border-white/15 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-200">
          <Target size={15} className="mr-2 inline"/>
          Skenario BUY jika kondisi membaik · BUKAN ENTRY AKTIF
        </summary>
        <p className="mt-2 text-xs leading-5 text-amber-100">
          Pemicu, SL, dan TP di bawah hanya skenario historis untuk diamati.
          Kondisi awal belum memenuhi syarat BUY. Harus dihitung ulang
          setelah candle EOD berikutnya dan diverifikasi di broker.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Pemicu pantau",watch.entry],
            ["SL teoritis",watch.stopLoss],
            ["TP1 teoritis",watch.takeProfit1],
            ["TP2 teoritis",watch.takeProfit2],
          ].map(([label,n])=><div className="rounded-lg border border-white/10 p-2"
            key={String(label)}>
            <p className="text-[11px] text-slate-400">{label}</p>
            <p className="mt-1 text-sm font-semibold text-slate-100">
              {rupiah(n as number|null)}
            </p>
          </div>)}
        </div>
      </details>}
      <p className="mt-4 text-xs leading-5 text-slate-300">
        Support EOD 20 sesi: <strong>{rupiah(brief.support)}</strong>
        {" "}· Resistance EOD 20 sesi: <strong>{rupiah(brief.resistance)}</strong>.
        Ini area historis, bukan harga pasti untuk membeli.
      </p>
      <div className="mt-4 rounded-lg border border-amber-300/20 bg-amber-300/[.035] p-3">
        <p className="flex items-center gap-2 text-xs font-semibold text-amber-100">
          <ShieldAlert size={15}/> Fundamental belum diverifikasi
        </p>
        <p className="mt-1 text-xs leading-5 text-slate-300">
          Label BAGUS/BURUK hanya menyatakan kondisi teknikal EOD, bukan
          perusahaan bagus/buruk secara fundamental. Laba, valuasi,
          informasi emiten, kualitas transaksi, orderbook dan aksi
          korporasi perlu diperiksa sebelum keputusan investasi.
        </p>
      </div>
      <details className="mt-3 rounded-lg border border-white/10 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-slate-200">
          Mengapa hasilnya demikian? Lihat indikator dan pemeriksaan data
        </summary>
        <div className="mt-2 space-y-1">
          {brief.explanations.map((line,i)=><p key={i} className="text-xs leading-5 text-slate-300">
            {line}
          </p>)}
          {brief.blockers.map((line,i)=><p key={"block-"+i}
            className="text-xs leading-5 text-amber-100">{line}</p>)}
        </div>
      </details>
      <p className="mt-3 text-[11px] leading-5 text-slate-400">
        Validitas skenario hanya sampai candle EOD baru tersedia. Saat
        pasar buka, periksa harga terbaru, spread, volume, status sesi,
        fraksi harga BEI, dan batas risiko sebelum mempertimbangkan order.
        Analisis ini tidak mengirim transaksi.
      </p>
    </div>
  </section>;
}
