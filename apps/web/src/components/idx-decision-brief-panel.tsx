"use client";
import {ArrowDownRight,ShieldAlert,Target} from "lucide-react";
import type {IdxDecisionBrief} from "@/lib/idx-decision-brief";
import {IdxRiskSizingWorksheet} from "@/components/idx-risk-sizing-worksheet";

const rupiah=(n:number|null)=>n===null||!Number.isFinite(n)||n<=0?"—":
  "Rp"+n.toLocaleString("id-ID",{maximumFractionDigits:2});

/** One answer per ticker. Never display breakout triggers or levels above close. */
export function IdxDecisionBriefPanel({brief}:{brief:IdxDecisionBrief}){
  const pull=brief.pullbackPlan;
  const swing=brief.swingDecision;
  const showSwing=Boolean(swing&&swing.status!=="WAIT"&&
    swing.entry!==null&&swing.entry<brief.referenceClose&&
    swing.stopLoss!==null&&swing.takeProfit1!==null);
  const confirmed=showSwing&&swing?.status==="BUY_CONFIRMED_EOD";
  const isPullback=!showSwing&&brief.action==="WATCH_PULLBACK"&&
    pull?.status==="WATCH_PULLBACK"&&pull.entry!==null&&
    pull.entry<brief.referenceClose;
  const isExit=brief.action==="REVIEW_EXIT";
  const isWatching=brief.action==="WATCH_SUPPORT"&&!!pull?.observedSupport;
  const isDataIssue=brief.condition==="DATA_PERLU_CEK";
  const statusClass=confirmed?"border-emerald-300/30 text-emerald-100":
    showSwing?"border-cyan-300/30 text-cyan-100":
    isPullback?"border-emerald-300/30 text-emerald-100":
    isWatching?"border-cyan-300/30 text-cyan-100":
    isExit?"border-rose-300/30 text-rose-100":"border-amber-300/30 text-amber-100";
  return <section className="work-card overflow-hidden border-[#486353]"
    aria-label="Kesimpulan analisis saham entry di support, stop loss dan take profit">
    <div className="border-b border-white/10 bg-[#18312a] p-4 sm:p-5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#b6dfc4]">
        ANALISIS SAHAM · {brief.symbol}.JK · SUPPORT ONLY
      </p>
      <h2 className="mt-1 text-xl font-bold text-white">
        Kondisi saham dan harga entry di support
      </h2>
      <p className="mt-1 text-xs text-slate-300">
        Berdasarkan candle penutupan EODHD {brief.asOf}, bukan harga broker live.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-white/15 bg-white/[.035] p-3">
          <p className="text-[11px] uppercase text-slate-400">Kondisi teknikal</p>
          <p className="mt-1 text-lg font-bold text-white">{brief.conditionLabel}</p>
          <p className="mt-2 text-xs leading-5 text-slate-300">{brief.conditionReason}</p>
        </div>
        <div className={"rounded-xl border bg-white/[.025] p-3 "+statusClass}>
          <p className="text-[11px] uppercase opacity-80">Keputusan entry saham</p>
          <p className="mt-1 text-lg font-bold">{brief.actionLabel}</p>
          <p className="mt-2 text-xs leading-5">{brief.actionReason}</p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-100">
        <strong>Tindakan:</strong> {brief.waitInstruction}
      </p>
      <p className="mt-2 text-xs text-slate-300">
        Perubahan 1 sesi: {brief.lastDayChangePercent===null?"—":
          (brief.lastDayChangePercent>0?"+":"")+
          brief.lastDayChangePercent.toFixed(2)+"%"}.
        {" "}Kenaikan satu hari tidak otomatis berarti sinyal BUY atau tren naik terkonfirmasi.
      </p>
    </div>
    <div className="p-4 sm:p-5">
      {swing&&<section className="mb-4 rounded-lg border border-white/10 p-3" aria-label="Weekly Daily swing context">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-200">
          <strong>Swing Weekly–Daily</strong>
          <span>Weekly: {swing.weeklyTrend} ({swing.weeklyWeeks} minggu selesai)</span>
          <span>Daily: {swing.dailyTrend}</span>
          <span>{confirmed?"BUY TERKONFIRMASI (candle EOD)":
            showSwing?"PANTAU BUY (BERSYARAT)":"WAIT"}</span>
        </div>
        <p className="mt-2 text-xs leading-5 text-slate-400">
          Analisis 1W dihitung dari candle 1D; minggu berjalan dikecualikan.
          Konfirmasi EOD bukan harga broker atau izin order otomatis.
        </p>
      </section>}
      {showSwing&&swing&&<section className="mb-4 rounded-xl border border-cyan-300/25 bg-cyan-300/[.035] p-3"
        aria-label="Skenario entry support dan konfirmasi Daily">
        <p className="text-sm font-semibold text-cyan-100">
          {confirmed?"BUY TERKONFIRMASI DI EOD — PERIKSA BROKER":
            "PANTAU BUY · SKENARIO SUPPORT BERSYARAT"}
        </p>
        <p className="mt-2 text-xs text-slate-200">
          Support {rupiah(swing.supportLow)} – {rupiah(swing.supportHigh)}.
          Entry/SL/TP di bawah adalah skenario riset, bukan order atau
          harga eksekusi.
        </p>
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-semibold text-slate-300">
            Lihat syarat konfirmasi dan risiko
          </summary>
          <div className="mt-2 space-y-1">
            {Object.entries(swing.confirmation).map(([key,value])=>
              <p key={key} className={"text-xs "+(value?"text-emerald-200":"text-amber-100")}>
                {value?"✓":"○"} {key}
              </p>)}
            {swing.reasons.map((v,i)=><p key={"r"+i} className="text-xs text-slate-300">{v}</p>)}
            {swing.warnings.map((v,i)=><p key={"w"+i} className="text-xs text-amber-100">{v}</p>)}
          </div>
        </details>
      </section>}
      <section className="mb-4 rounded-xl border border-white/10 p-3 sm:p-4"
        aria-label="Audit indikator EMA20 EMA50 RSI14 dan volume yang menyebabkan WAIT">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-200">
          Mengapa hasilnya {brief.conditionLabel}?
        </p>
        <p className="mt-1 text-xs leading-5 text-slate-400">
          Indikator dihitung dari candle EODHD {brief.asOf}. Bandingkan nilainya, bukan hanya
          warna sinyal. Kolom ini tidak mengklaim verifikasi fundamental atau harga live.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {brief.indicatorAudit.map(item=><div key={item.label}
            className="rounded-lg border border-white/10 bg-white/[.025] p-3">
            <p className="text-[11px] text-slate-400">{item.label}</p>
            <p className="mt-1 text-base font-bold text-white tabular-nums">{item.actual}</p>
            <p className={"mt-2 text-[11px] font-semibold "+
              (item.status==="PASS"?"text-emerald-200":
               item.status==="FAIL"?"text-amber-100":"text-slate-400")}>
              {item.status==="PASS"?"LOLOS":
               item.status==="FAIL"?"BELUM LOLOS":"DATA BELUM ADA"}
            </p>
            <p className="mt-1 text-[11px] leading-4 text-slate-400">{item.requirement}</p>
          </div>)}
        </div>
      </section>
      {isPullback&&pull&&<section className="mb-4 rounded-xl border border-emerald-300/25 bg-emerald-300/[.045] p-4"
        aria-label="Support terkonfirmasi untuk pemantauan buy">
        <p className="flex items-center gap-2 text-xs font-bold text-emerald-200">
          <Target size={15}/> PANTAU BUY ON PULLBACK · BUKAN ORDER
        </p>
        <p className="mt-2 text-lg font-bold text-white">
          Zona support {rupiah(pull.zoneLow)} – {rupiah(pull.zoneHigh)}
        </p>
        <p className="mt-2 text-xs leading-5 text-slate-300">
          {pull.method==="SWING_EMA20_CONFLUENCE"?
            "Satu swing low terkonfirmasi + konfluensi EMA20":
            pull.touches+" pantulan swing low terkonfirmasi"}:
          {" "}{pull.touchDates.join(", ")}. Entry berada
          {" "}{pull.distanceFromClosePct?.toFixed(2)}% di bawah penutupan.
          Pantau pantulan, periksa volume dan broker. Stop tidak menjamin batas rugi saat gap.
        </p>
        <p className="mt-2 text-xs leading-5 text-emerald-100">
          {pull.tp1Source==="CONFIRMED_SWING_RESISTANCE"?
            "TP1 memakai swing resistance historis.":
            "TP1 memakai proyeksi 1,6R; BELUM menjadi resistance yang diverifikasi."}
        </p>
        <p className="mt-2 text-xs leading-5 text-amber-100">{pull.confirmation}</p>
      </section>}
      {!showSwing&&isWatching&&pull?.observedSupport&&<div className="mb-4 rounded-xl border border-cyan-300/25 bg-cyan-300/[.035] p-4" aria-label="Support historis observasi tanpa entry">
        <p className="text-xs font-bold uppercase text-cyan-200">SUPPORT TERIDENTIFIKASI · BELUM ENTRY</p>
        <p className="mt-2 text-lg font-bold text-white">
          {rupiah(pull.observedSupport.low)} – {rupiah(pull.observedSupport.high)}
        </p>
        <p className="mt-2 text-xs leading-5 text-slate-300">{pull.observedSupport.evidence}</p>
        <p className="mt-2 text-xs leading-5 text-amber-100">
          Alasan belum BUY ({pull.rejectionStage}): {pull.reasons[0]??"Setup belum tervalidasi."}
          {" "}Harga dalam kotak ini bukan instruksi buy limit dan belum mempunyai SL/TP sah.
        </p>
      </div>}
      {!showSwing&&!isPullback&&!isWatching&&!isDataIssue&&brief.support!==null&&
        brief.support>0&&<section
        className="mb-4 rounded-xl border border-cyan-300/20 p-3 sm:p-4"
        aria-label="Level low historis 20 sesi tanpa konfirmasi entry">
        <p className="text-xs font-semibold uppercase tracking-wide text-cyan-200">
          Referensi low 20 sesi · BUKAN entry
        </p>
        <p className="mt-1 text-lg font-semibold text-white">{rupiah(brief.support)}</p>
        <p className="mt-2 text-xs leading-5 text-slate-300">
          Titik low ini dihitung dari 20 candle terakhir dan belum tentu support kuat
          atau telah terkonfirmasi dua pantulan. Jangan menggunakan harga ini sebagai buy
          limit, SL, ataupun TP. Syarat tren dan pantulan tetap berlaku.
        </p>
      </section>}
      {!showSwing&&!isPullback&&!isDataIssue&&!isWatching&&<p className="mb-4 rounded-lg border border-amber-200/20 p-3 text-xs leading-6 text-amber-100">
        <strong>WAIT · tidak ada entry BUY yang dapat digunakan.</strong>
        {" "}{pull?.reasons[0]??pull?.vetoes[0]??"Support belum cukup terkonfirmasi."}
        {" "}Sistem tidak menggantinya dengan harga breakout di atas penutupan.
      </p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {([
          ["Harga EOD",brief.referenceClose],
          ["Tunggu di support",showSwing?swing!.entry:isPullback?pull.entry:null],
          ["Entry BUY",showSwing?swing!.entry:isPullback?pull.entry:null],
          ["Stop loss",showSwing?swing!.stopLoss:isPullback?pull.stopLoss:null],
          ["Take profit 1",showSwing?swing!.takeProfit1:isPullback?pull.takeProfit1:null],
          ["Take profit 2",showSwing?swing!.takeProfit2:isPullback?pull.takeProfit2:null],
        ] as [string,number|null][]).map(([label,n])=><div key={label}
          className="min-w-0 rounded-lg border border-white/10 bg-white/[.025] p-3">
          <p className="text-[11px] text-slate-400">{label}</p>
          <p className="mt-2 break-words text-base font-bold tabular-nums text-white">{rupiah(n)}</p>
        </div>)}
      </div>
      {showSwing&&swing&&swing.entry!==null&&swing.stopLoss!==null&&
        swing.takeProfit1!==null&&<IdxRiskSizingWorksheet
          entry={swing.entry} stop={swing.stopLoss} tp1={swing.takeProfit1}/>}
      {isExit&&brief.exitBelow!==null&&<div className="mt-4 rounded-xl border border-rose-300/25 p-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-rose-100">
          <ArrowDownRight size={17}/> Tinjau risiko saham yang sudah dimiliki
        </p>
        <p className="mt-1 text-sm text-slate-200">
          Evaluasi posisi jika harga turun di bawah {rupiah(brief.exitBelow)}.
          Tidak ada short-selling atau rekomendasi BUY ketika tren turun.
        </p>
      </div>}
      <p className="mt-4 text-xs leading-5 text-slate-400">
        Support historis 20 sesi {rupiah(brief.support)} · Resistance historis 20 sesi
        {" "}{rupiah(brief.resistance)}. Ini hanya rentang historis, bukan level entry.
        TP1 bisa berasal dari resistance terkonfirmasi atau proyeksi R/R seperti ditandai pada kartu. Tidak ada jaminan harga tercapai.
      </p>
      <div className="mt-4 rounded-lg border border-amber-300/20 p-3">
        <p className="flex items-center gap-2 text-xs font-semibold text-amber-100">
          <ShieldAlert size={15}/> Status fundamental dan eksekusi
        </p>
        <p className="mt-1 text-xs leading-5 text-slate-300">
          BAGUS/BURUK hanya teknikal, fundamental emiten belum diverifikasi di pencarian ini.
          Harga broker, spread, lot, corporate action dan sesi harus dicek manual.
          Tidak ada order otomatis. Jika terjadi candle EOD baru, rencana harus dihitung ulang.
        </p>
      </div>
      <details className="mt-3 rounded-lg border border-white/10 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-slate-200">Indikator dan alasan WAIT</summary>
        <div className="mt-2 space-y-1">
          {brief.explanations.map((line,i)=><p key={i} className="text-xs text-slate-300">{line}</p>)}
          {brief.blockers.map((line,i)=><p key={"block-"+i} className="text-xs text-amber-100">{line}</p>)}
          {pull?.vetoes.map((line,i)=><p key={"pull-"+i} className="text-xs text-amber-100">{line}</p>)}
        </div>
      </details>
    </div>
  </section>;
}
