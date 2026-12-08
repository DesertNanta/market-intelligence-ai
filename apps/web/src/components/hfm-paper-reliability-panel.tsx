"use client";

import { AlertTriangle, CheckCircle2, Clock3, ShieldAlert } from "lucide-react";
import type { HfmPaperReliability } from "@/lib/hfm-v2-research";

const wita = (v: string | null) => v
  ? new Date(v).toLocaleString("id-ID", {
    timeZone: "Asia/Makassar", day: "2-digit", month: "short",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }) + " WITA" : "—";

const stateLabel: Record<HfmPaperReliability["status"], string> = {
  OBSERVING: "MONITORING · BELUM ADA BUKTI GANGGUAN",
  ATTENTION: "PERLU PEMERIKSAAN",
  UNVERIFIED: "PROSES BELUM TERVERIFIKASI",
  UNINITIALIZED: "PAPER BELUM DIINISIALISASI",
};

const flagMessage: Record<HfmPaperReliability["flags"][number], string> = {
  PAPER_PROCESS_NOT_OBSERVED:
    "Proses paper tidak terdeteksi pada pemeriksaan Windows; cek jendela Paper Engine, jangan hapus lock.",
  PAPER_PROCESS_UNVERIFIED:
    "Status proses paper tidak pasti. File lock saja bukan bukti engine berjalan.",
  OPEN_PAST_DEADLINE:
    "Posisi masih OPEN setelah deadline jurnal. Periksa kuotasi segar dan log Paper Engine; dashboard tidak menutup posisi.",
  CANDIDATES_WAITING_DURING_OPEN:
    "Kandidat BUY/SELL berikutnya belum diproses karena ada posisi paper OPEN. Ini antrean normal, bukan order baru.",
  UNPROCESSED_WITHOUT_OPEN:
    "Ada kandidat yang belum diproses cukup lama tanpa posisi paper OPEN. Periksa kuotasi dan proses Paper Engine.",
  NEW_CANDIDATES_PENDING:
    "Kandidat baru masih dalam masa awal pemrosesan; belum berarti terjadi kegagalan.",
};

function isAttention(flag: HfmPaperReliability["flags"][number]) {
  return flag === "OPEN_PAST_DEADLINE" ||
    flag === "PAPER_PROCESS_NOT_OBSERVED" ||
    flag === "UNPROCESSED_WITHOUT_OPEN";
}

export function HfmPaperReliabilityPanel({
  reliability,
}: {reliability?: HfmPaperReliability}) {
  return <section className="rounded-xl border border-white/10 p-4 md:p-5"
    aria-label="Phase 4.3 paper reliability diagnostics">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-bold text-white">
          <ShieldAlert size={16} className="text-cyan-200"/>
          Phase 4.3 · Paper Engine Reliability
        </h3>
        <p className="mt-2 text-xs leading-6 text-slate-400">
          Audit baca-saja terhadap antrean sinyal, deadline paper, dan bukti proses Windows.
          Tidak membuka atau menutup posisi.
        </p>
      </div>
      <span className={"work-tag " +
        (reliability?.status === "ATTENTION" ? "text-rose-200" :
          reliability?.status === "OBSERVING" ? "text-cyan-200" : "text-amber-200")}>
        {reliability ? stateLabel[reliability.status] : "BELUM TERSEDIA"}
      </span>
    </div>

    {!reliability ? <p className="mt-4 rounded-lg border border-amber-400/25 p-3 text-xs text-amber-100">
      Modul reliabilitas belum tersedia pada bridge ini. Perbarui backend Phase 4.3;
      jangan menyimpulkan Paper Engine sehat hanya dari status sebelumnya.
    </p> : <>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Bukti proses", reliability.paperProcessStatus],
          ["Kandidat belum diproses", String(reliability.unprocessedCandidates)],
          ["Antrean selama OPEN", reliability.blockedByOpenPosition ? "YA" : "TIDAK"],
          ["Lewat deadline", reliability.openDeadlineOverdueSeconds === null
            ? "BELUM TERBUKTI" :
            reliability.openDeadlineOverdueSeconds.toLocaleString("id-ID") + " detik"],
        ].map(([label, value]) => <div key={label}
          className="rounded-lg border border-white/10 bg-slate-950/30 p-3">
          <p className="text-[11px] text-slate-400">{label}</p>
          <p className="mt-2 break-words text-sm font-semibold text-slate-100">{value}</p>
        </div>)}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-400">
        <p className="flex items-center gap-2">
          <Clock3 size={13}/> Kandidat tertua belum diproses:
          {wita(reliability.oldestUnprocessedAtUTC)}
        </p>
        {reliability.oldestUnprocessedAgeSeconds !== null &&
          <p>Usia antrean: {Math.floor(reliability.oldestUnprocessedAgeSeconds / 60)} menit</p>}
        <p>Deadline OPEN: {wita(reliability.openDeadlineAtUTC)}</p>
      </div>
      {reliability.flags.length ? <div className="mt-4 space-y-2">
        {reliability.flags.map(flag => <div key={flag}
          className={"flex items-start gap-2 rounded-lg border p-3 text-xs leading-6 " +
            (isAttention(flag)
              ? "border-rose-400/25 text-rose-100"
              : "border-white/10 text-slate-300")}>
          {isAttention(flag) ? <AlertTriangle size={16} className="mt-1 shrink-0"/> :
            <CheckCircle2 size={16} className="mt-1 shrink-0 text-cyan-200"/>}
          <span>{flagMessage[flag]}</span>
        </div>)}
      </div> : <p className="mt-4 flex items-center gap-2 text-xs text-slate-300">
        <CheckCircle2 size={16} className="text-cyan-200"/>
        Tidak ada tanda masalah berdasarkan bukti yang tersedia; ini bukan jaminan loop MT5 sehat.
      </p>}
    </>}
    <p className="mt-4 text-xs leading-6 text-amber-100">
      PROCESS_MATCH hanya menunjukkan kecocokan nama proses dan lock lokal; tidak
      menjamin proses membaca MT5 atau folder yang benar. Simulasi bisa menunggu
      kuotasi segar. Seluruh status tetap NOT READY FOR LIVE.
    </p>
  </section>;
}
