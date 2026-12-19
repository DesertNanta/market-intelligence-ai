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
  const pull=brief.pullbackPlan;
  const isPullback=brief.action==="WATCH_PULLBACK"&&pull?.status==="WATCH_PULLBACK";
  const isBuy=brief.action==="WATCH_BUY"&&main!==null;
  const primaryEntry=isPullback?(pull?.entry??null):isBuy?main.entry:null;
  const primarySL=isPullback?(pull?.stopLoss??null):isBuy?main.stopLoss:null;
  const primaryTP1=isPullback?(pull?.takeProfit1??null):isBuy?main.takeProfit1:null;
  const primaryTP2=isPullback?(pull?.takeProfit2??null):isBuy?main.takeProfit2:null;
  const isExit=brief.action==="REVIEW_EXIT";
  const dataIssue=brief.condition==="DATA_PERLU_CEK";
  const indicatorClass=dataIssue?
    "border-amber-300/30 bg-amber-300/5 text-amber-100":
    brief.condition==="BAGUS_TEKNIKAL"?
      "border-emerald-300/30 bg-emerald-300/5 text-emerald-100":
      brief.condition==="BURUK_TEKNIKAL"?
        "border-rose-300/30 bg-rose-300/5 text-rose-100":
        "border-slate-300/20 bg-white/[.035] text-slate-100";
  const statusClass=isPullback?"border-emerald-300/30 text-emerald-100":
    isBuy?"border-cyan-300/30 text-cyan-100":
    isExit?"border-rose-300/30 text-rose-100":
      "border-amber-300/30 text-amber-100";
  return <section className="work-card overflow-hidden border-[#4b6659]"
    aria-label="Kesimpulan kondisi saham dan harga menunggu entry stop loss take profit">
    <div className="border-b border-white/10 bg-[#18312a] p-4 sm:p-5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#b6dfc4]">
        JAWABAN ANALISIS SAHAM · {brief.symbol}.JK
      </p>
      <h2 className="mt-1 text-xl font-bold text-white">Bagus atau buruk? Entry di support atau breakout?</h2>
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
      {isPullback&&pull&&<section className="mb-4 rounded-xl border border-emerald-300/30 bg-emerald-300/[.055] p-4"
        aria-label="Prioritas buy on pullback di support terkonfirmasi">
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">
          PRIORITAS · BUY ON PULLBACK · PERLU KONFIRMASI
        </p>
        <p className="mt-2 text-xl font-bold text-white">
          Zona support: {rupiah(pull.zoneLow)} – {rupiah(pull.zoneHigh)}
        </p>
        <p className="mt-2 text-xs leading-6 text-emerald-100">
          {pull.touches} swing low terkonfirmasi pada {pull.touchDates.join(", ")}.
          Entry indikatif {rupiah(pull.entry)} ({pull.distanceFromClosePct?.toFixed(2)}%
          di bawah penutupan EOD); SL {rupiah(pull.stopLoss)}, TP1 {rupiah(pull.takeProfit1)}
          {" "}(swing resistance), TP2 {rupiah(pull.takeProfit2)} (proyeksi ≥2,5R).
        </p>
        <p className="mt-2 text-xs leading-6 text-slate-300">
          {pull.confirmation} Support dapat jebol. Order tidak dikirim dan
          harga broker saat sesi berikutnya belum terverifikasi.
        </p>
      </section>}
      {!isPullback&&pull?.status==="NO_SETUP"&&
        <p className="mb-3 rounded-lg border border-white/10 p-3 text-xs leading-5 text-slate-400">
          <strong className="text-slate-200">Buy on pullback belum memenuhi syarat:</strong>
          {" "}{pull.reasons[0]??"Belum ada support kuat yang lolos validasi."}
          {" "}Strategi breakout tetap dipantau sebagai alternatif.
        </p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Harga EOD",brief.referenceClose],
          [isExit?"Pemicu pemulihan":isPullback?"Pantau pullback":"Tunggu sampai",brief.waitAt],
          ["Entry BUY",primaryEntry],
          ["Stop loss",primarySL],
          ["Take profit 1",primaryTP1],
          ["Take profit 2",primaryTP2],
        ].map(([label,n])=><div key={String(label)}
          className="min-w-0 rounded-lg border border-white/10 bg-white/[.025] p-3">
          <p className="text-[11px] text-slate-400">{label}</p>
          <p className="mt-2 break-words text-base font-bold tabular-nums text-white">
            {rupiah(n as number|null)}
          </p>
        </div>)}
      </div>
      {isPullback&&<p className="mt-3 text-xs leading-5 text-emerald-100">
        <Target size={14} className="mr-1 inline"/>
        Pantau pemantulan pada support, bukan mengejar harga breakout.
        TP1 hanya ditampilkan bila swing resistance historis menawarkan setidaknya sekitar 1,5R.
        Stop loss tidak menjamin keluar tepat di harga tersebut ketika terjadi gap/slippage.
      </p>}
      {isBuy&&<p className="mt-3 text-xs leading-5 text-cyan-100">
        <ArrowUpRight size={14} className="mr-1 inline"/>
        Rencana BUY berupa breakout bersyarat pada sesi berikutnya, bukan
        beli di harga EOD atau perintah order. Risk/reward teoritis TP1
        {" "}{main.rewardRisk1.toFixed(2)}R, TP2 {main.rewardRisk2.toFixed(2)}R.
      </p>}
      {!isBuy&&!isPullback&&<p className="mt-3 text-xs leading-5 text-amber-100">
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
      {isPullback&&brief.breakoutAlternative&&<details className="mt-4 rounded-xl border border-white/15 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-200">
          <ArrowUpRight size={15} className="mr-1 inline"/>
          Alternatif: beli saat breakout (harga lebih tinggi, bukan prioritas)
        </summary>
        <p className="mt-2 text-xs leading-5 text-slate-400">
          Jika harga tidak pullback ke support, jangan mengejar tanpa batas.
          Setup breakout ini masih bersyarat; penembusan, volume, dan harga
          broker harus diperiksa sebelum mempertimbangkan entry.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([
            ["Pemicu breakout",brief.breakoutAlternative.entry],
            ["SL breakout",brief.breakoutAlternative.stopLoss],
            ["TP1 breakout",brief.breakoutAlternative.takeProfit1],
            ["TP2 breakout",brief.breakoutAlternative.takeProfit2],
          ] as [string,number][]).map(([label,n])=><div
            className="rounded-lg border border-white/10 p-2" key={label}>
            <p className="text-[11px] text-slate-400">{label}</p>
            <p className="mt-1 text-sm font-semibold text-white">{rupiah(n)}</p>
          </div>)}
        </div>
      </details>}
      {watch&&!dataIssue&&!isPullback&&<details className="mt-4 rounded-xl border border-white/15 p-3">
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
